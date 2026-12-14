-- Keep import coverage queries bounded by active revision lookups and avoid JIT overhead in interactive reports.
create or replace function public.import_first_results(p_batch uuid,p_core text,p_advanced text)
returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with active as materialized (
  select a.owner_id,a.hand_id,a.revision_id,a.hero_seat,a.occurred_at,
    a.currency,a.minor_scale,a.big_blind,a.tournament_id,a.session_id,s.position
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
  where e.eligibility='eligible' and e.exclusion_reason is null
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

-- Keep import drills on the same owner-scoped population as first results.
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

alter function public.finance_hand_report(jsonb,text,text,text) set jit=off;
alter function public.finance_hand_rows(jsonb,integer,integer) set jit=off;
alter function public.import_statistics_pending(uuid,text,integer) set jit=off;
