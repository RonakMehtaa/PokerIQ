-- Treat the saved clock as a wall time for display and date filtering.
-- This never writes or asserts a UTC timestamp on the hand.
create function public.poker_recorded_clock(p_source text)
returns timestamp without time zone
language sql immutable strict security invoker set search_path='' as $$
select case when pg_catalog.pg_input_is_valid(parsed.wall,'timestamp without time zone')
  then parsed.wall::timestamp end
from (
 select replace(left(p_source,19),'/','-') wall
 where p_source ~ '^[0-9]{4}[-/][0-9]{2}[-/][0-9]{2}[ T]([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]( ?(Z|UTC|GMT|[+-][0-9]{2}:?[0-9]{2}))?$'
) parsed
$$;

revoke all on function public.poker_recorded_clock(text) from public,anon;
grant execute on function public.poker_recorded_clock(text) to authenticated;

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
    else (p_filters->>'from' is null or coalesce(a.occurred_at,public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp') at time zone 'UTC')>=(p_filters->>'from')::timestamptz)
      and (p_filters->>'through' is null or coalesce(a.occurred_at,public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp') at time zone 'UTC')<(p_filters->>'through')::timestamptz) end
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
 select e.*,coalesce(public.poker_recorded_clock(src.observed_metadata->>'sourceTimestamp'),
   e.occurred_at at time zone 'UTC') moment
 from selected e
 join public.hand_revisions r on (r.owner_id,r.id)=(e.owner_id,e.revision_id)
 left join public.source_records src on (src.owner_id,src.id)=(r.owner_id,r.source_record_id)
 where e.net is not null
   and (p_measure is distinct from 'bb' or (e.bb is not null and e.big_blind>0))
), recovery as (
 select f.batch_id
 from public.import_batch_files f
 join public.import_file_records fr on (fr.owner_id,fr.file_id)=(f.owner_id,f.id)
 join public.source_records sr on (sr.owner_id,sr.id)=(fr.owner_id,fr.source_record_id)
 join available a on (a.owner_id,a.hand_id)=(sr.owner_id,sr.hand_id)
 where f.owner_id=(select auth.uid()) and f.status='complete' and f.artifact_id=sr.artifact_id
   and p_filters->>'batch' is null and not exists(select from selected where net is not null)
 group by f.batch_id order by count(distinct sr.hand_id) desc,f.batch_id limit 1
), series as (
 select e.moment,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) actual,
   sum(case when p_measure='bb' then delta_micro/(1000000*nullif(big_blind,0)::numeric) else delta_micro/1000000 end) adjustment,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='showdown') showdown,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='nonshowdown') nonshowdown,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='unclassified') unclassified,
   count(*)::int hands,count(delta_micro)::int adjusted_hands,
   bool_or(kind='showdown') has_showdown,
   bool_or(kind='nonshowdown') has_nonshowdown,
   bool_or(kind='unclassified') has_unclassified
 from eligible_chart_hands e where e.moment is not null group by e.moment
), point_rows as (
 select *,row_number() over(order by moment) ord,count(*) over() total,
  sum(hands) over w hand_count,
  sum(actual) over w running, sum(actual+coalesce(adjustment,0)) over w adjusted,
  sum(coalesce(showdown,0)) over w sd, sum(coalesce(nonshowdown,0)) over w nsd,
  sum(coalesce(unclassified,0)) over w uc
 from series window w as (order by moment)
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
 'recovery_batch',coalesce(p_filters->>'batch',(select batch_id::text from recovery)),
 'excluded_incomplete',(select count(*) from base
   where source_kind='import' and coverage in ('partial_import','partial_manual')
     and (p_filters->>'scopeUnit' is null or unit=p_filters->>'scopeUnit')),
 'plotted',coalesce((select sum(hands) from series),0),
 'plotted_adjusted',coalesce((select sum(adjusted_hands) from series),0),
 'plotted_showdown',exists(select from series where has_showdown),
 'plotted_nonshowdown',exists(select from series where has_nonshowdown),
 'plotted_unclassified',exists(select from series where has_unclassified),
 'series',coalesce((select jsonb_agg(jsonb_build_object(
    'label',to_char(moment,'YYYY-MM-DD HH24:MI:SS'),
    'time',extract(epoch from moment),
    'hands',hand_count,'actual',running::text,'adjusted',adjusted::text,
    'showdown',sd::text,'nonshowdown',nsd::text,'unclassified',uc::text) order by ord)
   from point_rows where ord=1 or ord=total or (ord-1)%greatest(1,ceil(total/160.0)::int)=0),'[]'),
 'issues',coalesce((select sum(f.rejected+f.unsupported) from public.hand_import_file_summary f
   where f.owner_id=(select auth.uid()) and f.batch_id::text=p_filters->>'batch'),0)
)
$$;
