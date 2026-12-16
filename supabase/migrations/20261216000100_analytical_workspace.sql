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
    select hand_id from public.import_active_hands((p_filters->>'batch')::uuid)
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

create or replace function public.statistics_drill_matches(p_version text,p_filters jsonb,p_metric text,p_bucket text)
returns table(hand_id uuid,seat_index smallint,revision_id uuid,outcome text,supporting_sequences integer[],numerator text,denominator text,opportunity_key text)
language sql stable security invoker set search_path='' as $$
with evidence as (
  select p.hand_id,p.seat_index,p.revision_id,e.opportunity_key,e.supporting_sequences,e.numerator::text,e.denominator::text,
    case when e.coverage not in ('complete_import','partial_import','invalid') and
       p_filters->>'sample' is distinct from 'descriptive' and
       e.metric_key not in ('net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net')
       then 'non_representative_sample' else e.exclusion_reason end outcome
  from public.statistics_scoped_population(p_version,p_filters) p join public.metric_evidence e on
    (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.version_id)
  where e.metric_key=p_metric and p.state='ready'
    and e.metric_key<>'advanced_context'
    and (p_version<>'advanced-nlhe-1'
      or (p_filters->>'street' is null or e.evidence_context->>'street'=p_filters->>'street')
      and (p_filters->>'relative' is null or e.evidence_context->>'relative'=p_filters->>'relative' and e.evidence_context->>'street'<>'preflop')
      and (p_filters->>'stealPosition' is null or e.evidence_context->>'stealPosition'=p_filters->>'stealPosition'))
    and (p_filters->>'unit' is null or p_filters->>'unit'=(case when p.currency is not null then
      p.currency||':'||p.minor_scale else 'chips:'||p.tournament_id end))
)
select e.hand_id,e.seat_index,e.revision_id,e.outcome,e.supporting_sequences,e.numerator,e.denominator,e.opportunity_key from evidence e where case p_bucket
 when 'exclusions' then e.outcome is not null
 when 'numerator' then e.outcome is null and e.numerator<>'0'
 when 'misses' then e.outcome is null and e.denominator<>'0' and e.numerator='0'
 else e.outcome is null and e.denominator<>'0' end
$$;

-- Read only the current evidence needed by Overview. All monetary aggregates
-- remain decimal strings and all joins stay under the caller's RLS policies.
create or replace function public.poker_workspace_overview(p_filters jsonb,p_measure text)
returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with base as materialized (
 select p.*,m.session_id,coalesce(p.position,'unknown') pos
 from public.study_population(p_filters-'scopeUnit',array[coalesce(p_filters->>'player','hero')]) p
 left join lateral (
   select session_id from public.session_hand_memberships m
   where (m.owner_id,m.hand_id)=(p.owner_id,p.hand_id) order by manual_override desc,id limit 1
 ) m on true
), units as (
 select unit,count(*) hands from base group by unit order by unit limit 40
), selected_unit as (
 select coalesce(p_filters->>'scopeUnit',(select unit from units order by hands desc,unit limit 1)) unit
), population as materialized (
 select b.* from base b
 where p_filters->>'scopeUnit' is null or b.unit=p_filters->>'scopeUnit'
), evidence as materialized (
 select p.*,m.*,case when m.showdowns=1 then 'showdown'
   when m.showdowns=0 then 'nonshowdown' else 'unclassified' end kind,
   a.delta_micro
 from population p
 left join lateral (
  select max(n) filter(where metric='net') net,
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
  ) e where e.eligibility='eligible' and e.exclusion_reason is null and
    (p_filters->>'sample'='descriptive' or e.coverage in ('complete_import','partial_import') or e.metric in ('net','bb100','showdowns'))
 ) m on true
 left join public.all_in_awards a on (a.owner_id,a.revision_id,a.seat,a.engine,a.definition)=
   (p.owner_id,p.revision_id,p.seat_index,'nlhe-equity-1','all-in-nlhe-1') and a.net=m.net and p.unit=(select unit from selected_unit)
), selected as materialized (
 select * from evidence where unit=(select unit from selected_unit)
), breakdown as (
 select pos,
   count(*)::int hands,
   count(bb) filter(where big_blind>0)::int bb_count,
   sum(vpip_n)::text vpip_n,sum(vpip_d)::text vpip_d,
   sum(pfr_n)::text pfr_n,sum(pfr_d)::text pfr_d,
   sum(three_bet_n)::text three_bet_n,sum(three_bet_d)::text three_bet_d
 from selected group by pos
), stakes as (
 select pos,big_blind::text blind,sum(bb)::text net from selected where bb is not null and big_blind>0
 group by grouping sets ((pos,big_blind),(big_blind))
), source_order as materialized (
 select sr.hand_id,min(fr.record_index)+1 ordinal
 from public.import_batch_files f
 join public.import_file_records fr on (fr.owner_id,fr.file_id)=(f.owner_id,f.id)
 join public.source_records sr on (sr.owner_id,sr.id)=(fr.owner_id,fr.source_record_id)
 where f.owner_id=(select auth.uid()) and f.batch_id::text=p_filters->>'batch'
   and f.status='complete' and f.artifact_id=sr.artifact_id
   and (select count(*) from public.import_batch_files f2 where (f2.owner_id,f2.batch_id)=(f.owner_id,f.batch_id))=1
   and not exists(select from selected where occurred_at is not null)
 group by sr.hand_id
), series as (
 select date_trunc(case when p_filters->>'period' in ('week','month') then p_filters->>'period' else 'day' end,
     occurred_at at time zone 'UTC')::date as "day",
   source_order.ordinal,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) actual,
   sum(case when p_measure='bb' then delta_micro/(1000000*nullif(big_blind,0)::numeric) else delta_micro/1000000 end) adjustment,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='showdown') showdown,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='nonshowdown') nonshowdown,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='unclassified') unclassified,
   count(*)::int hands
 from selected left join source_order using(hand_id)
 where (occurred_at is not null or source_order.ordinal is not null) and net is not null
   and (p_measure is distinct from 'bb' or (bb is not null and big_blind>0))
 group by 1,2
), point_rows as (
 select *,row_number() over(order by day,ordinal) ord,count(*) over() total,
  sum(actual) over w running, sum(actual+coalesce(adjustment,0)) over w adjusted,
  sum(coalesce(showdown,0)) over w sd, sum(coalesce(nonshowdown,0)) over w nsd,
  sum(coalesce(unclassified,0)) over w uc
 from series window w as (order by day,ordinal)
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
 select count(net)::int reconciled,count(bb) filter(where big_blind>0)::int bb_count,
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
 'source_ordered',exists(select from series where ordinal is not null),
 'series',coalesce((select jsonb_agg(jsonb_build_object('label',coalesce(day::text,'Hand '||ordinal),'hands',hands,'actual',running::text,'adjusted',adjusted::text,
    'showdown',sd::text,'nonshowdown',nsd::text,'unclassified',uc::text) order by day,ordinal)
   from point_rows where ord=1 or ord=total or (ord-1)%greatest(1,ceil(total/160.0)::int)=0),'[]'),
 'issues',coalesce((select sum(f.rejected+f.unsupported) from public.hand_import_file_summary f
   where f.owner_id=(select auth.uid()) and f.batch_id::text=p_filters->>'batch'),0)
)
$$;
revoke all on function public.poker_workspace_overview(jsonb,text) from public,anon;
grant execute on function public.poker_workspace_overview(jsonb,text) to authenticated;
alter function public.statistics_totals(text,jsonb) set jit=off;
alter function public.study_report(jsonb,text,text[],text[]) set jit=off;

-- Apply analytical membership before the existing bounded library query.
create or replace function public.poker_scoped_hand_library(p_filters jsonb)
returns setof public.hand_library language sql stable security invoker set search_path='' set jit=off as $$
select h.* from public.hand_library h
where h.owner_id=(select auth.uid()) and h.id in (
  select p.hand_id from public.statistics_scoped_population('core-nlhe-1',
    case when p_filters ? 'player' then p_filters else p_filters||'{"player":"all"}'::jsonb end) p
)
$$;
revoke all on function public.poker_scoped_hand_library(jsonb) from public,anon;
grant execute on function public.poker_scoped_hand_library(jsonb) to authenticated;
