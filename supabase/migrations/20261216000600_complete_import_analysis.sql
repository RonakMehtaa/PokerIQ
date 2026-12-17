-- Match batches by stable hand ID. The outer population already resolves the active revision.
create or replace function public.statistics_population(p_version text,p_filters jsonb)
returns table(owner_id uuid,hand_id uuid,revision_id uuid,seat_index smallint,player_id uuid,coverage text,
  state text,version_id uuid,currency text,minor_scale smallint,tournament_id uuid,big_blind bigint)
language sql stable security invoker set search_path='' as $$
select distinct on(a.hand_id,s.player_id) a.owner_id,a.hand_id,a.revision_id,s.seat_index,s.player_id,a.coverage,
  coalesce(run.status,'pending'),v.id,a.currency,a.minor_scale,a.tournament_id,a.big_blind
from public.statistics_active_hands a
join public.hand_seats s on (s.owner_id,s.revision_id)=(a.owner_id,a.revision_id) and s.player_id is not null
left join public.calculation_versions v on v.owner_id=a.owner_id and v.calculation_key='core_statistics' and v.version=p_version
left join public.metric_revision_runs run on (run.owner_id,run.revision_id,run.calculation_version_id)=(a.owner_id,a.revision_id,v.id)
where a.owner_id=(select auth.uid())
  and (p_filters->>'includeIncompleteImports'='true'
    or not (a.source_kind='import' and a.coverage in ('partial_import','partial_manual')))
  and case coalesce(p_filters->>'player','hero')
    when 'hero' then s.seat_index=a.hero_seat
    when 'all' then true else s.player_id::text=p_filters->>'player' end
  and (p_filters->>'mode' is null or a.mode::text=p_filters->>'mode')
  and (p_filters->>'source' is null or a.source_kind=p_filters->>'source')
  and (p_filters->>'currency' is null or a.currency=p_filters->>'currency')
  and (p_filters->>'scopeUnit' is null or p_filters->>'scopeUnit'=case when a.currency is not null
    then a.currency||':'||a.minor_scale else 'chips:'||a.tournament_id end)
  and (p_filters->>'small' is null or a.small_blind::text=p_filters->>'small')
  and (p_filters->>'big' is null or a.big_blind::text=p_filters->>'big')
  and case when p_filters ? 'batch' then a.hand_id in (
    select sr.hand_id from public.import_batch_files f
    join public.import_file_records fr on (fr.owner_id,fr.file_id)=(f.owner_id,f.id)
    join public.source_records sr on (sr.owner_id,sr.id)=(fr.owner_id,fr.source_record_id)
    where f.owner_id=(select auth.uid()) and f.batch_id=(p_filters->>'batch')::uuid
      and fr.status in ('accepted','partial','duplicate','rejected') and sr.hand_id is not null
  ) else true end
  and case when p_filters->>'undated'='true' then a.occurred_at is null
    else (p_filters->>'from' is null or a.occurred_at>=(p_filters->>'from')::timestamptz)
      and (p_filters->>'through' is null or a.occurred_at<(p_filters->>'through')::timestamptz) end
  and (p_filters->>'session' is null or a.session_id::text=p_filters->>'session')
  and (p_filters->>'coverage' is null or a.coverage=p_filters->>'coverage')
  and (p_filters->>'capacity' is null or a.capacity::text=p_filters->>'capacity')
  and (p_filters->>'position' is null or coalesce((
    select evidence_position from public.metric_evidence e
    where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(a.owner_id,a.revision_id,s.seat_index,v.id)
      and e.metric_key='hands'
  ),s.position,'unknown')=p_filters->>'position')
order by a.hand_id,s.player_id,(s.seat_index=a.hero_seat) desc nulls last,s.seat_index
$$;

-- Hand History remains an inspection surface, including incomplete imports.
create or replace function public.poker_scoped_hand_library(p_filters jsonb)
returns setof public.hand_library language sql stable security invoker set search_path='' set jit=off as $$
select h.* from public.hand_library h
where h.owner_id=(select auth.uid()) and h.id in (
  select p.hand_id from public.statistics_scoped_population('core-nlhe-1',
    (case when p_filters ? 'player' then p_filters else p_filters||'{"player":"all"}'::jsonb end)||'{"includeIncompleteImports":"true"}'::jsonb) p
)
$$;

-- Keep import coverage queries bounded by active revision lookups and avoid JIT overhead in interactive reports.
create or replace function public.import_first_results(p_batch uuid,p_core text,p_advanced text)
returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with active as materialized (
  select a.owner_id,a.hand_id,a.revision_id,a.hero_seat,a.occurred_at,
    a.currency,a.minor_scale,a.big_blind,a.tournament_id,a.session_id,a.coverage,s.position
  from public.import_active_hands(p_batch) a
  left join public.hand_seats s on (s.owner_id,s.revision_id,s.seat_index)=(a.owner_id,a.revision_id,a.hero_seat)
), versions as (
  select id,version from public.calculation_versions where owner_id=(select auth.uid())
    and calculation_key='core_statistics' and version in (p_core,p_advanced)
), runs as (
  select v.version,r.status from active a cross join versions v
  cross join lateral (
    select status from public.metric_revision_runs r
    where (r.owner_id,r.revision_id,r.calculation_version_id)=(a.owner_id,a.revision_id,v.id)
    -- Keep this as a lookup on the unique revision/version key.
    limit 1
  ) r
), metrics as materialized (
  select a.hand_id,a.occurred_at,a.position,a.currency,a.minor_scale,a.big_blind,a.tournament_id,
    e.metric_key,e.numerator,e.denominator
  from active a join public.metric_evidence e on (e.owner_id,e.revision_id,e.seat_index)=(a.owner_id,a.revision_id,a.hero_seat)
  join versions v on v.id=e.calculation_version_id
  where a.coverage not in ('partial_import','partial_manual')
    and e.eligibility='eligible' and e.exclusion_reason is null
    and case when v.version=p_core then e.metric_key in ('vpip','pfr','three_bet','net')
      else e.metric_key in ('wtsd','wsd') end
), rates as (
  select metric_key,sum(numerator)::text numerator,sum(denominator)::text denominator
  from metrics where metric_key<>'net' group by metric_key
), net as (
  select * from metrics where metric_key='net'
), units as (
  select currency,minor_scale,tournament_id,count(*) hands,sum(numerator)::text net,
    count(nullif(big_blind,0)) blind_count,
    (select coalesce(jsonb_agg(to_jsonb(stakes)),'[]'::jsonb) from (
      select n.big_blind::text blind,sum(n.numerator)::text net from net n
      where n.currency=g.currency and n.minor_scale=g.minor_scale and n.big_blind>0 group by n.big_blind
    ) stakes) bb_stakes,
    (select public.finance_curve(coalesce(jsonb_agg(jsonb_build_object(
          'id',n.hand_id,'day',to_char(n.occurred_at at time zone 'UTC','YYYY-MM-DD'),'increment',n.numerator::text
        ) order by n.occurred_at,n.hand_id),'[]'::jsonb))
      from net n where n.currency is not distinct from g.currency
        and n.minor_scale is not distinct from g.minor_scale and n.tournament_id is not distinct from g.tournament_id
        and n.occurred_at is not null) curve,
    (select coalesce(jsonb_agg(to_jsonb(split) order by split.position),'[]'::jsonb) from (
      select coalesce(n.position,'Unknown') position,count(*) hands,sum(n.numerator)::text net
      from net n where n.currency is not distinct from g.currency
        and n.minor_scale is not distinct from g.minor_scale and n.tournament_id is not distinct from g.tournament_id group by 1
    ) split) position_net,
    (select jsonb_agg(jsonb_build_object('id', hand_id,'net', numerator::text) order by numerator desc,hand_id)
      from (select hand_id,numerator from net n where n.currency is not distinct from g.currency
        and n.minor_scale is not distinct from g.minor_scale and n.tournament_id is not distinct from g.tournament_id
        and numerator>0 order by numerator desc,hand_id limit 3) wins) winners,
    (select jsonb_agg(jsonb_build_object('id', hand_id,'net', numerator::text) order by numerator,hand_id)
      from (select hand_id,numerator from net n where n.currency is not distinct from g.currency
        and n.minor_scale is not distinct from g.minor_scale and n.tournament_id is not distinct from g.tournament_id
        and numerator<0 order by numerator,hand_id limit 3) losses) losers
  from net g group by currency,minor_scale,tournament_id
), positions as (
  select coalesce(a.position,'Unknown') position,count(*) hands,count(n.hand_id) reconciled
  from active a left join net n on n.hand_id=a.hand_id where a.hero_seat is not null group by 1
)
select jsonb_build_object(
  'hands',(select count(*) from active),
  'hero',(select count(hero_seat) from active),
  'position',(select count(position) from active),
  'dated',(select count(occurred_at) from active),
  'grouped',(select count(session_id) from active),
  'reconciled',(select count(*) from net),
  'coreReady',(select count(*) from runs where version=p_core and status='ready'),
  'advancedReady',(select count(*) from runs where version=p_advanced and status='ready'),
  'failed',(select count(*) from runs where status='failed'),
  'rates',coalesce((select jsonb_object_agg(metric_key,to_jsonb(rates)-'metric_key') from rates),'{}'::jsonb),
  'units',coalesce((select jsonb_agg(to_jsonb(units) order by currency,minor_scale,tournament_id) from units),'[]'::jsonb),
  'positions',coalesce((select jsonb_agg(to_jsonb(positions) order by hands desc,position) from positions),'[]'::jsonb)
)
$$;

create or replace function public.finance_sessions(p_filters jsonb)
returns table(id uuid,label text,mode text,source text,started_at timestamptz,ended_at timestamptz,day text,
  unit text,stake text,sec bigint,invested numeric,returned numeric,before numeric,net numeric,
  expenses numeric,tips numeric,rewards numeric,fees numeric,bounties numeric,refunds numeric,
  recorded bigint,eligible bigint,coverage text[],settings jsonb,status text)
language sql stable security invoker set search_path='' as $$
with f as (select public.finance_bounds(p_filters) b), base as materialized (
  select s.*,ld.settings j,coalesce(s.ended_at,s.started_at) occurred,
    coalesce(ld.settings->>'currency',s.currency) code,
    coalesce((ld.settings->>'scale')::int,s.minor_scale) scale,
    case when s.namespace='live-logger' then 'live' else 'online' end origin
  from public.sessions s left join public.live_session_details ld on (ld.owner_id,ld.session_id)=(s.owner_id,s.id)
  cross join f where s.owner_id=(select auth.uid())
    and (nullif(f.b->>'mode','') is null or s.mode::text=f.b->>'mode')
    and (nullif(f.b->>'source','') is null or case f.b->>'source'
      when 'live' then s.namespace='live-logger' when 'online' then s.namespace<>'live-logger'
      when 'import' then s.namespace<>'live-logger' else false end)
    and (nullif(f.b->>'session','') is null or s.id::text=f.b->>'session')
    and (nullif(f.b->>'venue','') is null or coalesce(s.label,s.namespace)=f.b->>'venue')
    and (nullif(f.b->>'q','') is null or strpos(lower(concat_ws(' ',s.label,s.namespace,ld.settings->>'notes')),lower(left(f.b->>'q',100)))>0)
    and (f.b->>'from' is null or coalesce(s.ended_at,s.started_at)>=(f.b->>'from')::timestamptz)
    and (f.b->>'through' is null or coalesce(s.ended_at,s.started_at)<(f.b->>'through')::timestamptz)
), hand_count as (
  select b.id,count(*) recorded,count(*) filter(where h.eligibility='eligible' and h.exclusion_reason is null
    and h.coverage='complete_import') eligible,
    array_agg(distinct coalesce(o.coverage,case when b.namespace='live-logger' then 'partial_live_note'
      when r.origin='import' and r.status='complete' then 'complete_import' when r.origin='import' then 'partial_import'
      when r.status='complete' then 'complete_manual' else 'partial_manual' end)) coverage,
    case when count(distinct (r.small_blind,r.big_blind))=1 then min(r.small_blind) end sm,
    case when count(distinct (r.small_blind,r.big_blind))=1 then min(r.big_blind) end bb
  from base b join public.session_hand_memberships m on (m.owner_id,m.session_id)=(b.owner_id,b.id)
  join public.hands ah on (ah.owner_id,ah.id)=(m.owner_id,m.hand_id)
  join public.hand_revisions r on (r.owner_id,r.id)=(ah.owner_id,ah.active_revision_id)
  left join lateral (select v.coverage from public.live_hand_observations v
    where (v.owner_id,v.hand_id)=(ah.owner_id,ah.id) order by v.created_at,v.id limit 1) o on true
  left join public.calculation_versions cv on cv.owner_id=b.owner_id and cv.calculation_key='core_statistics' and cv.version='core-nlhe-1'
  left join public.metric_revision_runs run on (run.owner_id,run.revision_id,run.calculation_version_id)=(b.owner_id,r.id,cv.id) and run.status='ready'
  left join public.metric_evidence h on (h.owner_id,h.revision_id,h.seat_index,h.calculation_version_id)=(b.owner_id,r.id,r.hero_seat,run.calculation_version_id)
    and h.metric_key='hands' and h.opportunity_key='player-hand'
  where r.status='complete' or (r.origin<>'import' and not exists (
    select from public.hand_revisions original where (original.owner_id,original.hand_id)=(ah.owner_id,ah.id)
      and original.origin='import'
  ))
  group by b.id
), amounts as (
  select b.*,coalesce(h.recorded,0) recorded,coalesce(h.eligible,0) eligible,coalesce(h.coverage,'{}') coverage,
    case when b.j is not null then public.finance_minor(b.j->>'small',case when b.mode='cash' then b.scale else 0 end) else h.sm end sm,
    case when b.j is not null then public.finance_minor(b.j->>'big',case when b.mode='cash' then b.scale else 0 end) else h.bb end bb,
    public.finance_minor(b.j->>'initial',b.scale) + (select coalesce(sum(public.finance_minor(v,b.scale)),0)
      from jsonb_array_elements_text(coalesce(b.j->'additional','[]')) v) paid,
    public.finance_minor(b.j->>case when b.mode='cash' then 'cashOut' else 'payout' end,b.scale) got,
    case when b.mode='cash' then public.finance_minor(b.j->>'expenses',b.scale) end exp,
    case when b.mode='cash' then public.finance_minor(b.j->>'tips',b.scale) end tips,
    case when b.mode='cash' then public.finance_minor(b.j->>'rewards',b.scale) end rewards,
    case when b.mode='tournament' then public.finance_minor(b.j->>'fees',b.scale) end fees,
    case when b.mode='tournament' then public.finance_minor(b.j->>'bounties',b.scale) end bounties,
    case when b.mode='tournament' then public.finance_minor(b.j->>'refunds',b.scale) end refunds,
    case when b.started_at is not null and b.ended_at is not null and b.j->>'breakSeconds' ~ '^[0-9]{1,10}$'
      then greatest(0,floor(extract(epoch from b.ended_at-b.started_at))-(b.j->>'breakSeconds')::bigint)::bigint end sec
  from base b left join hand_count h on h.id=b.id
), normalized as (
  select a.*,case when a.ended_at is not null then a.got-a.paid end before,
    case when a.ended_at is not null then a.got-a.paid-coalesce(a.exp,0)-coalesce(a.tips,0)+coalesce(a.rewards,0)
      -coalesce(a.fees,0)+coalesce(a.bounties,0)+coalesce(a.refunds,0) end net,
    case when a.mode='tournament' then 'tourmoney:' else '' end||a.code||':'||a.scale unit,
    case when a.mode='tournament' then 'chips ' else '' end || a.sm||'/'||a.bb stake
  from amounts a
)
select n.id,coalesce(n.label,n.namespace),n.mode::text,n.origin,n.started_at,n.ended_at,
  (n.occurred at time zone coalesce(p_filters->>'zone','UTC'))::date::text,n.unit,n.stake,n.sec,
  n.paid,n.got,n.before,n.net,n.exp,n.tips,n.rewards,n.fees,n.bounties,n.refunds,n.recorded,n.eligible,n.coverage,n.j,
  case when n.ended_at is null then 'active' when n.net is null then 'incomplete' else 'complete' end
from normalized n where (nullif(p_filters->>'currency','') is null or n.code=p_filters->>'currency')
  and (nullif(p_filters->>'unit','') is null or n.unit=p_filters->>'unit')
  and (nullif(p_filters->>'small','') is null or n.sm::text=p_filters->>'small')
  and (nullif(p_filters->>'big','') is null or n.bb::text=p_filters->>'big')
  and (nullif(p_filters->>'status','') is null or p_filters->>'status'=case
    when n.ended_at is null then 'active' when n.net is null then 'incomplete' else 'complete' end)
  and (nullif(p_filters->>'outcome','') is null or
    case p_filters->>'outcome' when 'win' then n.net>0 when 'loss' then n.net<0 when 'even' then n.net=0 end)
$$;

-- Read only the current evidence needed by Overview. All monetary aggregates
-- remain decimal strings and all joins stay under the caller's RLS policies.
create or replace function public.poker_workspace_overview(p_filters jsonb,p_measure text)
returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with available as materialized (
 select p.*,m.session_id,coalesce(p.position,'unknown') pos
 from public.study_population((p_filters-'scopeUnit')||'{"includeIncompleteImports":"true"}'::jsonb,array[coalesce(p_filters->>'player','hero')]) p
 left join lateral (
   select session_id from public.session_hand_memberships m
   where (m.owner_id,m.hand_id)=(p.owner_id,p.hand_id) order by manual_override desc,id limit 1
 ) m on true
), preferred as (
 select coalesce(p_filters->>'overviewDefault'='true',false) and exists(
   select from available where mode='cash' and source_kind='import'
     and coverage not in ('partial_import','partial_manual')
 ) as imported_cash
), base as materialized (
 select a.* from available a where (select imported_cash from preferred) is not true
   or (a.mode='cash' and a.source_kind='import')
), units as (
 select unit,count(*) hands from base where unit is not null and not (source_kind='import' and coverage in ('partial_import','partial_manual'))
 group by unit order by count(*) desc,unit limit 40
), selected_unit as (
 select coalesce(p_filters->>'scopeUnit',(select unit from units order by hands desc,unit limit 1)) unit
), population as materialized (
 select b.* from base b
 where (p_filters->>'scopeUnit' is null or b.unit=p_filters->>'scopeUnit')
   and not (b.source_kind='import' and b.coverage in ('partial_import','partial_manual'))
), evidence as materialized (
 select p.*,m.*,case when m.showdowns=1 then 'showdown'
   when m.showdowns=0 then 'nonshowdown' else 'unclassified' end kind,
   a.delta_micro
 from population p
 left join lateral (
  select max(n) filter(where metric='net' and exclusion_reason is null) net,
    bool_or(metric='net' and exclusion_reason='unreconciled_settlement') unreconciled,
    max(n) filter(where metric='bb100') bb,
    sum(n) filter(where metric='vpip') vpip_n,sum(d) filter(where metric='vpip') vpip_d,
    sum(n) filter(where metric='pfr') pfr_n,sum(d) filter(where metric='pfr') pfr_d,
    sum(n) filter(where metric='three_bet') three_bet_n,sum(d) filter(where metric='three_bet') three_bet_d,
    sum(n) filter(where metric='wtsd') wtsd_n,sum(d) filter(where metric='wtsd') wtsd_d,
    sum(n) filter(where metric='wsd') wsd_n,sum(d) filter(where metric='wsd') wsd_d,
    max(n) filter(where metric='showdowns') showdowns
  from (
   select metric_key metric,numerator n,denominator d,exclusion_reason,
     eligibility,coverage from public.metric_evidence e
   where (e.owner_id,e.revision_id,e.seat_index)=(p.owner_id,p.revision_id,p.seat_index)
     and (p.core_state='ready' and e.calculation_version_id=p.core_id and metric_key in ('net','bb100','vpip','pfr','three_bet')
       or p.advanced_state='ready' and e.calculation_version_id=p.advanced_id and metric_key in ('wtsd','wsd','showdowns'))
  ) e where (e.eligibility='eligible' and e.exclusion_reason is null and
    (p_filters->>'sample'='descriptive' or e.coverage in ('complete_import','partial_import') or e.metric in ('net','bb100','showdowns')))
    or (e.metric='net' and e.exclusion_reason='unreconciled_settlement')
 ) m on true
 left join public.all_in_awards a on (a.owner_id,a.revision_id,a.seat,a.engine,a.definition)=
   (p.owner_id,p.revision_id,p.seat_index,'nlhe-equity-1','all-in-nlhe-1') and a.net=m.net and p.unit=(select unit from selected_unit)
), selected as materialized (
 select * from evidence where unit=(select unit from selected_unit)
), breakdown as (
 select pos,
   count(*)::int hands,
   sum(net)::text net,count(net)::int reconciled,
   count(bb) filter(where big_blind>0)::int bb_count,
   sum(vpip_n)::text vpip_n,sum(vpip_d)::text vpip_d,
   sum(pfr_n)::text pfr_n,sum(pfr_d)::text pfr_d,
   sum(three_bet_n)::text three_bet_n,sum(three_bet_d)::text three_bet_d
 from selected group by pos
), stakes as (
 select pos,big_blind::text blind,sum(bb)::text net from selected where bb is not null and big_blind>0
 group by grouping sets ((pos,big_blind),(big_blind))
), eligible_chart_hands as materialized (
 select * from selected where net is not null
   and (p_measure is distinct from 'bb' or (bb is not null and big_blind>0))
), verified_links as materialized (
 select f.id file_id,f.artifact_id,f.batch_id,f.file_name,sr.hand_id,min(fr.record_index)+1 ordinal
 from public.import_batch_files f
 join public.import_file_records fr on (fr.owner_id,fr.file_id)=(f.owner_id,f.id)
 join public.source_records sr on (sr.owner_id,sr.id)=(fr.owner_id,fr.source_record_id)
 join population p on (p.owner_id,p.hand_id)=(sr.owner_id,sr.hand_id)
 where f.owner_id=(select auth.uid())
   and (p_filters->>'batch' is null or f.batch_id::text=p_filters->>'batch')
   and f.status='complete' and f.artifact_id=sr.artifact_id
   and fr.status in ('accepted','partial','duplicate','rejected')
   and (exists(select from eligible_chart_hands where occurred_at is null)
     or (p_filters->>'batch' is null and not exists(select from selected where net is not null)))
 group by f.id,f.artifact_id,f.batch_id,f.file_name,sr.hand_id
), ordered_file as (
 -- Copies of the exact original have identical record ordinals.
 select case when count(distinct artifact_id)=1 then min(file_id::text)::uuid end id
 from (
   select file_id,artifact_id from verified_links l join eligible_chart_hands e using(hand_id)
   group by file_id,artifact_id having count(*)=(select count(*) from eligible_chart_hands)
 ) candidates
), source_order as (
 select l.hand_id,l.ordinal from verified_links l where l.file_id=(select id from ordered_file)
), series as (
 select case when source_order.ordinal is null then e.occurred_at end moment,
   source_order.ordinal,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) actual,
   sum(case when p_measure='bb' then delta_micro/(1000000*nullif(big_blind,0)::numeric) else delta_micro/1000000 end) adjustment,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='showdown') showdown,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='nonshowdown') nonshowdown,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='unclassified') unclassified,
   count(*)::int hands,count(delta_micro)::int adjusted_hands,
   bool_or(kind='showdown') has_showdown,
   bool_or(kind='nonshowdown') has_nonshowdown,
   bool_or(kind='unclassified') has_unclassified
 from eligible_chart_hands e left join source_order using(hand_id)
 where e.occurred_at is not null or source_order.ordinal is not null
 group by 1,2
), assigned_files as (
 select distinct on (hand_id) hand_id,file_id,batch_id,file_name
 from verified_links order by hand_id,artifact_id,file_id
), file_subtotals as (
 select a.file_id,a.batch_id,a.file_name,count(*)::int hands,
   sum(case when p_measure='bb' then h.bb::numeric/nullif(h.big_blind,0) else h.net end) net
 from eligible_chart_hands h left join assigned_files a using(hand_id)
 where not exists(select from series)
 group by a.file_id,a.batch_id,a.file_name
), ranked_files as (
 select *,row_number() over(order by hands desc,file_name,file_id) ord from file_subtotals
), file_groups as (
 select batch_id,file_name label,hands,net::text net,ord
 from ranked_files where ord<=10
 union all
 select null,'Other sources',sum(hands)::int,sum(net)::text,11::bigint
 from ranked_files where ord>10 having count(*)>0
), point_rows as (
 select *,row_number() over(order by moment,ordinal) ord,count(*) over() total,
  sum(hands) over w hand_count,
  sum(actual) over w running, sum(actual+coalesce(adjustment,0)) over w adjusted,
  sum(coalesce(showdown,0)) over w sd, sum(coalesce(nonshowdown,0)) over w nsd,
  sum(coalesce(unclassified,0)) over w uc
 from series window w as (order by moment,ordinal)
), sessions as (
 select s.id,s.label,max(e.occurred_at) last_hand,count(*)::int hands,
     count(e.net)::int reconciled,sum(e.net)::text net,
     sum(e.vpip_n)::text vpip_n,sum(e.vpip_d)::text vpip_d,
     sum(e.pfr_n)::text pfr_n,sum(e.pfr_d)::text pfr_d
 from selected e join public.sessions s on (s.owner_id,s.id)=(e.owner_id,e.session_id)
 where s.namespace<>'live-logger' group by s.id,s.label
 order by last_hand desc nulls last,s.id limit 6
), totals as (
 select count(*)::int observed,count(*) filter(where occurred_at is null)::int undated,
  count(*) filter(where coverage in ('complete_import','complete_manual'))::int complete,
  count(*) filter(where coverage not in ('complete_import','complete_manual'))::int partial,
  count(*) filter(where core_state='ready')::int core_ready,
  count(*) filter(where advanced_state='ready')::int advanced_ready,
  count(*) filter(where core_state='pending' or advanced_state='pending')::int pending,
  count(*) filter(where core_state='failed' or advanced_state='failed')::int failed,
  sum(vpip_n)::text vpip_n,sum(vpip_d)::text vpip_d,
  sum(pfr_n)::text pfr_n,sum(pfr_d)::text pfr_d,
  sum(three_bet_n)::text three_bet_n,sum(three_bet_d)::text three_bet_d,
  sum(wtsd_n)::text wtsd_n,sum(wtsd_d)::text wtsd_d,
  sum(wsd_n)::text wsd_n,sum(wsd_d)::text wsd_d
 from evidence
), financial as (
 select count(*)::int observed,count(net)::int reconciled,
  count(*) filter(where unreconciled and net is null)::int unreconciled,
  count(*) filter(where core_state='pending')::int core_pending,
  count(*) filter(where core_state='failed')::int core_failed,
  count(bb) filter(where big_blind>0)::int bb_count,
  count(net) filter(where occurred_at is null)::int undated_net,
  count(delta_micro)::int adjusted,count(delta_micro) filter(where occurred_at is not null)::int dated_adjusted,
  sum(net)::text net,sum(net) filter(where kind='showdown')::text showdown,
  sum(net) filter(where kind='nonshowdown')::text nonshowdown,
  sum(net) filter(where kind='unclassified')::text unclassified
 from selected
)
select jsonb_build_object(
 'totals',(select to_jsonb(totals) from totals),'financial',(select to_jsonb(financial) from financial),
 'unit',(select unit from selected_unit),'units',coalesce((select jsonb_agg(unit order by unit) from units),'[]'),
 'bb_stakes',coalesce((select jsonb_agg(to_jsonb(s)-'pos') from stakes s where s.pos is null),'[]'),
 'positions',coalesce((select jsonb_agg(to_jsonb(b)||jsonb_build_object('bb_stakes',
   coalesce((select jsonb_agg(to_jsonb(s)-'pos') from stakes s where s.pos=b.pos),'[]'))) from breakdown b),'[]'),
 'sessions',coalesce((select jsonb_agg(to_jsonb(s) order by last_hand desc nulls last,id) from sessions s),'[]'),
 'wins',coalesce((select jsonb_agg(to_jsonb(w)) from (select hand_id,net::text from selected where net>0 order by selected.net desc,hand_id limit 3) w),'[]'),
 'losses',coalesce((select jsonb_agg(to_jsonb(l)) from (select hand_id,net::text from selected where net<0 order by selected.net,hand_id limit 3) l),'[]'),
 'default_cash',(select imported_cash from preferred),
 'recovery_batch',coalesce(p_filters->>'batch',(
   select batch_id::text from verified_links group by batch_id
   order by count(distinct hand_id) desc,batch_id limit 1)),
 'source_ordered',exists(select from series where ordinal is not null),
 'excluded_incomplete',(select count(*) from base
   where source_kind='import' and coverage in ('partial_import','partial_manual')
     and (p_filters->>'scopeUnit' is null or unit=p_filters->>'scopeUnit')),
 'by_file',coalesce((select jsonb_agg(to_jsonb(g) order by g.ord) from file_groups g),'[]'),
 'plotted',coalesce((select sum(hands) from series),0),
 'plotted_adjusted',coalesce((select sum(adjusted_hands) from series),0),
 'plotted_showdown',exists(select from series where has_showdown),
 'plotted_nonshowdown',exists(select from series where has_nonshowdown),
 'plotted_unclassified',exists(select from series where has_unclassified),
 'series',coalesce((select jsonb_agg(jsonb_build_object(
    'label',coalesce(to_char(moment at time zone 'UTC','YYYY-MM-DD HH24:MI:SS')||' UTC','Source record '||ordinal),
    'hands',hand_count,'actual',running::text,'adjusted',adjusted::text,
    'showdown',sd::text,'nonshowdown',nsd::text,'unclassified',uc::text) order by ord)
   from point_rows where ord=1 or ord=total or (ord-1)%greatest(1,ceil(total/160.0)::int)=0),'[]'),
 'issues',coalesce((select sum(f.rejected+f.unsupported) from public.hand_import_file_summary f
   where f.owner_id=(select auth.uid()) and f.batch_id::text=p_filters->>'batch'),0)
)
$$;
