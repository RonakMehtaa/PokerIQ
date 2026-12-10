-- Add context to versioned evidence without changing stored core statistics.
alter table public.metric_evidence add column evidence_context jsonb not null default '{}'
  check (jsonb_typeof(evidence_context)='object');
grant insert(evidence_context) on public.metric_evidence to authenticated;

create or replace function public.persist_core_statistics(p_revision uuid,p_version text,p_rows jsonb,p_issue text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); v uuid; prior text;
begin
  if u is null or not exists(select 1 from public.hand_revisions
    where owner_id=u and id=p_revision and sealed) then raise insufficient_privilege; end if;
  if length(p_version) not between 1 and 50 or jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_array_length(p_rows)>(case when p_version='advanced-nlhe-1' then 1800 else 400 end) or octet_length(p_rows::text)>(case when p_version='advanced-nlhe-1' then 2097152 else 1048576 end) or length(p_issue)>60
    then raise exception 'Invalid metric evidence batch' using errcode='22023'; end if;
  insert into public.calculation_versions(calculation_key,version,metadata)
    values('core_statistics',p_version,'{"kind":"core_hand_metrics"}')
    on conflict(owner_id,calculation_key,version) do nothing;
  select id into strict v from public.calculation_versions where owner_id=u and calculation_key='core_statistics' and version=p_version;
  perform pg_advisory_xact_lock(hashtextextended(u::text||'/statistics/'||p_revision||'/'||v,0));
  select status into prior from public.metric_revision_runs where owner_id=u and revision_id=p_revision and calculation_version_id=v;
  if prior='ready' then return; end if;
  if p_issue is null then
    insert into public.metric_evidence(revision_id,seat_index,player_id,calculation_version_id,metric_key,opportunity_key,
      event_sequence,eligibility,outcome,exclusion_reason,numerator,denominator,opportunities,supporting_sequences,coverage,evidence_position,evidence_context)
    select p_revision,e.seat,e.player,v,e.metric,coalesce(e."opportunityKey",'player-hand'),e.sequences[1],
      case when e.qualified then 'eligible' else 'ineligible' end,null,e.reason,e.numerator,e.denominator,e.opportunities,
      e.sequences,e.coverage,e.position,coalesce(e.context,'{}'::jsonb)
    from jsonb_to_recordset(p_rows) as e(seat smallint,player uuid,metric text,qualified boolean,reason text,
      numerator numeric(40,0),denominator bigint,opportunities bigint,sequences integer[],coverage text,position text,"opportunityKey" text,context jsonb);
  end if;
  insert into public.metric_revision_runs(revision_id,calculation_version_id,status,issue)
    values(p_revision,v,case when p_issue is null then 'ready' else 'failed' end,p_issue)
    on conflict(owner_id,revision_id,calculation_version_id) do update
      set status=excluded.status,issue=excluded.issue,finished_at=now();
end;
$$;

create function public.statistics_scoped_population(p_version text,p_filters jsonb)
returns table(owner_id uuid,hand_id uuid,revision_id uuid,seat_index smallint,player_id uuid,coverage text,
  state text,version_id uuid,currency text,minor_scale smallint,tournament_id uuid,big_blind bigint)
language plpgsql stable security invoker set search_path='' as $$
declare dimensions constant text[] := array[
  'pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage'];
begin
  if not (p_filters ?| dimensions) and (p_version<>'advanced-nlhe-1' or p_filters->>'position' is null) then
    return query select * from public.statistics_population(p_version,p_filters);
    return;
  end if;

  return query
    select p.*
    from public.statistics_population(p_version,p_filters-'position') p
    join public.hand_seats s on (s.owner_id,s.revision_id,s.seat_index)=(p.owner_id,p.revision_id,p.seat_index)
    left join public.calculation_versions av on av.owner_id=p.owner_id and av.calculation_key='core_statistics' and av.version='advanced-nlhe-1'
    left join public.metric_evidence c on
      (c.owner_id,c.revision_id,c.seat_index,c.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,av.id)
      and c.metric_key='advanced_context' and c.opportunity_key='player-hand'
    where (p_filters->>'position' is null or coalesce(c.evidence_position,s.position,'unknown')=p_filters->>'position')
      and (not (p_filters ?| dimensions) or c.revision_id is not null and not exists (
        select 1 from jsonb_each_text(p_filters) f
        where f.key=any(dimensions) and coalesce(c.evidence_context->>f.key,'unknown') is distinct from f.value
      ));
end;
$$;

create or replace function public.statistics_totals(p_version text,p_filters jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
with population as materialized(select * from public.statistics_scoped_population(p_version,p_filters)),
config as (select p_filters->>'sample'='descriptive' as descriptive),
scope as (
  select p.big_blind, m.*,
    case when m.metric_key in ('net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net') then
      case when p.currency is not null then p.currency||':'||p.minor_scale else 'chips:'||p.tournament_id end
    end unit
  from population p cross join config
  -- Collapse action groups within each player-hand before aggregating the sample.
  cross join lateral (
    select e.metric_key,e.reason,e.coverage,
      bool_or(e.eligibility='eligible' and e.reason is null) qualified,
      sum(e.numerator) filter(where e.eligibility='eligible' and e.reason is null) numerator,
      sum(e.denominator) filter(where e.eligibility='eligible' and e.reason is null) denominator,
      sum(e.opportunities) filter(where e.eligibility='eligible' and e.reason is null) opportunities
    from (
      select e.metric_key,e.eligibility,e.numerator,e.denominator,e.opportunities,
        coalesce(e.coverage,p.coverage) coverage,
        case when not coalesce(config.descriptive,false) and coalesce(e.coverage,p.coverage) not in ('complete_import','partial_import','invalid')
          and e.metric_key not in ('net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net')
          then 'non_representative_sample' else e.exclusion_reason end reason
      from public.metric_evidence e
      where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.version_id)
        and e.metric_key<>'advanced_context'
        and (p_version<>'advanced-nlhe-1'
          or (p_filters->>'street' is null or e.evidence_context->>'street'=p_filters->>'street')
          and (p_filters->>'relative' is null or e.evidence_context->>'relative'=p_filters->>'relative' and e.evidence_context->>'street'<>'preflop')
          and (p_filters->>'stealPosition' is null or e.evidence_context->>'stealPosition'=p_filters->>'stealPosition'))
    ) e group by e.metric_key,e.reason,e.coverage
  ) m
  where p.state='ready'
),
tallies as (
  select metric_key metric,unit,reason,coverage,case when metric_key='bb100' then big_blind::text end blind,
    count(*)::text selected,(count(*) filter(where qualified))::text qualified,
    coalesce(sum(numerator),0)::text n,
    coalesce(sum(denominator),0)::text d,
    coalesce(sum(opportunities),0)::text opp
  from scope group by 1,2,3,4,5
), units as (
 select case when currency is not null then currency||':'||minor_scale else 'chips:'||tournament_id end unit,
 count(*)::text selected,(count(*) filter(where state='pending'))::text pending,
 (count(*) filter(where state='failed'))::text failed
 from population group by 1
), samples as (select coverage,count(*)::text count from population group by coverage),
pending_context as (
  select count(*) filter(where state='pending') awaiting, count(*) filter(where state='failed') failed
  from public.statistics_population(p_version,p_filters - array[
    'pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage'])
  where p_version='advanced-nlhe-1'
    and p_filters ?| array['pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage']
    and state<>'ready'
)
select jsonb_build_object('recorded',(select count(distinct hand_id)::text from population),
  'selected',(select count(*)::text from population),
  'pending',greatest((select count(*) from population where state='pending'),(select awaiting from pending_context))::text,
  'failed',greatest((select count(*) from population where state='failed'),(select failed from pending_context))::text,
  'coverage',coalesce((select jsonb_agg(to_jsonb(samples)) from samples),'[]'),
  'units',coalesce((select jsonb_agg(to_jsonb(units)) from units),'[]'),
  'tallies',coalesce((select jsonb_agg(to_jsonb(tallies)) from tallies),'[]'))
$$;

create or replace function public.statistics_drill(p_version text,p_filters jsonb,p_metric text,p_bucket text,p_offset integer default 0)
returns table(hand_id uuid,seat_index smallint,revision_id uuid,outcome text,supporting_sequences integer[],numerator text,denominator text)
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
select e.hand_id,e.seat_index,e.revision_id,e.outcome,e.supporting_sequences,e.numerator,e.denominator from evidence e where case p_bucket
 when 'exclusions' then e.outcome is not null
 when 'numerator' then e.outcome is null and e.numerator<>'0'
 else e.outcome is null and e.denominator<>'0' end
order by e.hand_id,e.seat_index,e.opportunity_key offset greatest(0,least(p_offset,10000)) limit 24
$$;

revoke all on function public.statistics_scoped_population(text,jsonb) from public,anon,authenticated;
grant execute on function public.statistics_scoped_population(text,jsonb) to authenticated;
