-- Group both existing versions from the active hand snapshot. No new evidence or definitions.
create function public.study_population(p_filters jsonb,p_subjects text[])
returns table(subject text,owner_id uuid,hand_id uuid,revision_id uuid,seat_index smallint,player_id uuid,
  coverage text,core_state text,advanced_state text,core_id uuid,advanced_id uuid,
  unit text,big_blind bigint,"position" text,starting text,card_coverage text,occurred_at timestamptz,
  mode text,source_kind text)
language sql stable security invoker set search_path='' as $$
select subject,p.owner_id,p.hand_id,p.revision_id,p.seat_index,p.player_id,p.coverage,p.state,
  coalesce(a_run.status,'pending'),p.version_id,av.id,
  case when p.currency is not null then p.currency||':'||p.minor_scale else 'chips:'||p.tournament_id end,
  p.big_blind,coalesce(ctx.evidence_position,hands_row.evidence_position,s.position,'unknown'),
  case when ctx.evidence_context->>'cardCoverage'='known' then ctx.evidence_context->>'starting' end,coalesce(ctx.evidence_context->>'cardCoverage','pending'),
  r.occurred_at,r.mode::text,case when r.namespace='live-logger' then 'live'
    when r.origin='import' or exists(select 1 from public.hand_revisions prior
      where (prior.owner_id,prior.hand_id)=(p.owner_id,p.hand_id) and prior.origin='import') then 'import'
    else 'manual' end
from unnest(p_subjects[1:3]) subject
cross join lateral public.statistics_population('core-nlhe-1', (p_filters - 'position')||jsonb_build_object('player',subject)) p
join public.hand_seats s on (s.owner_id,s.revision_id,s.seat_index)=(p.owner_id,p.revision_id,p.seat_index)
join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
left join public.calculation_versions av on av.owner_id=p.owner_id and av.calculation_key='core_statistics'
  and av.version='advanced-nlhe-1'
left join public.metric_revision_runs a_run on (a_run.owner_id,a_run.revision_id,a_run.calculation_version_id)=(p.owner_id,p.revision_id,av.id)
left join public.metric_evidence ctx on (ctx.owner_id,ctx.revision_id,ctx.seat_index,ctx.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,av.id)
  and ctx.metric_key='advanced_context' and ctx.opportunity_key='player-hand' and a_run.status='ready'
left join public.metric_evidence hands_row on (hands_row.owner_id,hands_row.revision_id,hands_row.seat_index,hands_row.calculation_version_id)
 =(p.owner_id,p.revision_id,p.seat_index,p.version_id) and hands_row.metric_key='hands' and hands_row.opportunity_key='player-hand' and p.state='ready'
where (p_filters->>'position' is null or coalesce(ctx.evidence_position,hands_row.evidence_position,s.position,'unknown')=p_filters->>'position')
  and (not (p_filters ?| array['pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage']) or not exists (
    select 1 from jsonb_each_text(p_filters) f
    where f.key in ('pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage')
      and (ctx.revision_id is null or coalesce(ctx.evidence_context->>f.key,'unknown') is distinct from f.value)
  ))
$$;

create function public.study_report(p_filters jsonb,p_dimension text,p_subjects text[],p_keys text[])
returns jsonb language sql stable security invoker set search_path='' as $$
with population as materialized (
  select * from public.study_population(p_filters,p_subjects)
  where p_dimension in ('player','position','relative','starting')
), cohorts as materialized (
  select p.*, case p_dimension when 'player' then subject when 'position' then position
    when 'starting' then coalesce(starting,'unknown') end cohort
  from population p where p_dimension<>'relative'
  union all
  select p.*, decision.relative from population p cross join lateral (
    select distinct e.evidence_context->>'relative' relative
    from public.metric_evidence e
    where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.advanced_id)
      and e.evidence_context->>'street' in ('flop','turn','river')
      and e.evidence_context->>'relative' in ('ip','oop','first','middle','last','unknown')
      and (p_filters->>'street' is null or e.evidence_context->>'street'=p_filters->>'street')
  ) decision where p_dimension='relative' and p.advanced_state='ready'
), versions as materialized (
  select c.*,v.version,v.state,v.id from cohorts c
    cross join lateral (values ('core-nlhe-1',c.core_state,c.core_id),('advanced-nlhe-1',c.advanced_state,c.advanced_id)) v(version,state,id)
  where p_dimension<>'relative' or v.version='advanced-nlhe-1'
), samples as (
  select cohort,version,count(*)::text selected,(count(*) filter(where state='pending'))::text pending,
    (count(*) filter(where state='failed'))::text failed
  from versions group by cohort,version
), coverage_rows as (
  select cohort,coverage,count(*)::text count from cohorts group by cohort,coverage
), coverage_groups as (
  select cohort,jsonb_agg(jsonb_build_object('coverage',coverage,'count',count)) entries from coverage_rows group by cohort
), composition as (
  select cohort,array_agg(distinct mode order by mode) modes from cohorts group by cohort
), units as (
  select distinct unit from population where unit is not null and (p_filters->>'unit' is null or unit=p_filters->>'unit')
  order by unit limit 32
), unit_rows as (
  select cohort,version,unit,count(*)::text selected,(count(*) filter(where state='pending'))::text pending,
    (count(*) filter(where state='failed'))::text failed
  from versions where unit in (select unit from units) and version='core-nlhe-1' group by cohort,version,unit
), unit_groups as (
  select cohort,version,jsonb_agg(to_jsonb(unit_rows)-array['cohort','version'] order by unit) entries
  from unit_rows group by cohort,version
), subjects as (
  select v.cohort,v.version,v.big_blind,m.*,
    case when m.financial then v.unit end unit
  from versions v cross join lateral (
    select metric,coverage,reason,financial,bool_or(eligible and reason is null) qualified,
      sum(numerator) filter (where eligible and reason is null) n,
      sum(denominator) filter (where eligible and reason is null) d,
      sum(opportunities) filter (where eligible and reason is null) opp
    from (
      select e.metric_key metric,e.coverage,flags.financial,e.eligibility='eligible' eligible,
        e.numerator,e.denominator,e.opportunities,
        case when not flags.financial and p_filters->>'sample' is distinct from 'descriptive'
          and e.coverage not in ('complete_import','partial_import','invalid') then 'non_representative_sample'
          else e.exclusion_reason end reason
      from public.metric_evidence e
      cross join lateral (select e.metric_key in ('net','awards','contributions','returns','wins','losses',
        'break_even','average_net','bb100','reported_net') financial) flags
      where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(v.owner_id,v.revision_id,v.seat_index,v.id)
        and e.metric_key=any(p_keys[1:96]) and e.metric_key<>'advanced_context'
        and (not flags.financial or (v.version='core-nlhe-1' and v.unit in (select unit from units)))
        and (p_dimension<>'relative' or e.evidence_context->>'relative'=v.cohort
          and e.evidence_context->>'street' in ('flop','turn','river'))
        and (v.version='core-nlhe-1' or (p_filters->>'street' is null or e.evidence_context->>'street'=p_filters->>'street')
          and (p_filters->>'relative' is null or e.evidence_context->>'relative'=p_filters->>'relative'
            and e.evidence_context->>'street'<>'preflop')
          and (p_filters->>'stealPosition' is null or e.evidence_context->>'stealPosition'=p_filters->>'stealPosition'))
    ) scope group by metric,coverage,reason,financial
  ) m where v.state='ready'
), tallies as (
  select cohort,version,metric,unit,reason,coverage,case when metric='bb100' then big_blind::text end blind,
    count(*)::text selected,(count(*) filter (where qualified))::text qualified,
    coalesce(sum(n),0)::text n,coalesce(sum(d),0)::text d,coalesce(sum(opp),0)::text opp
  from subjects group by 1,2,3,4,5,6,7
), tally_groups as (
  select cohort,version,jsonb_agg(to_jsonb(tallies)-array['cohort','version']) entries from tallies group by cohort,version
), rows as (
  select s.cohort,s.version,jsonb_build_object('selected',s.selected,'recorded',s.selected,'pending',s.pending,'failed',s.failed,
    'coverage',coalesce(c.entries,'[]'),'modes',to_jsonb(g.modes),'units',coalesce(u.entries,'[]'),'tallies',coalesce(t.entries,'[]')) sample
  from samples s join coverage_groups c using(cohort) join composition g using(cohort) left join unit_groups u using(cohort,version)
    left join tally_groups t using(cohort,version)
), unclassified as (
  select count(*) filter(where state='pending') pending,count(*) filter(where state='failed') failed
  from unnest(p_subjects[1:3]) subject cross join lateral public.statistics_population(
    'advanced-nlhe-1',(p_filters-'position')||jsonb_build_object('player',subject)
  ) p where p_filters ?| array['pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage']
    and p.state<>'ready'
), status as (
  select count(*)::text recorded,(count(*) filter (where starting is not null))::text known,
    (count(*) filter (where card_coverage='partial'))::text partial,
    (count(*) filter (where card_coverage='unknown'))::text unknown,
    (count(*) filter (where core_state='pending'))::text core_pending,(count(*) filter (where core_state='failed'))::text core_failed,
    greatest(count(*) filter (where advanced_state='pending'),(select pending from unclassified))::text advanced_pending,
    greatest(count(*) filter (where advanced_state='failed'),(select failed from unclassified))::text advanced_failed
  from population
)
select jsonb_build_object('status',(select to_jsonb(status) from status),'rows',coalesce((select jsonb_agg(to_jsonb(rows)) from rows),'[]'),
  'units',coalesce((select jsonb_agg(unit order by unit) from units),'[]'))
$$;

create function public.study_players(p_filters jsonb,p_query text,p_role text,p_sort text,p_offset integer)
returns table(id uuid,alias text,namespace text,source_key text,hero boolean,recorded text,eligible text,
  first_seen timestamptz,last_seen timestamptz,modes text[],sources text[],coverage text[],pending text)
language sql stable security invoker set search_path='' as $$
with identities as materialized (
  select i.*,exists(select 1 from public.hero_mappings h where (h.owner_id,h.player_id)=(i.owner_id,i.id)) hero
  from public.player_identities i where i.owner_id=(select auth.uid())
    and (coalesce(p_query,'')='' or strpos(lower(concat_ws(' ',i.alias,i.source_key,i.namespace)),lower(left(p_query,100)))>0
      or exists(select 1 from public.player_source_identifiers si where (si.owner_id,si.player_id)=(i.owner_id,i.id)
        and strpos(lower(si.identifier),lower(left(p_query,100)))>0))
), history as (
  select p.player_id,count(*) recorded,count(*) filter(where e.eligibility='eligible' and e.exclusion_reason is null
    and (p_filters->>'sample'='descriptive' or p.coverage in ('complete_import','partial_import'))) eligible,
    min(p.occurred_at) first_seen,max(p.occurred_at) last_seen,array_agg(distinct p.mode) modes,
    array_agg(distinct p.source_kind) sources,array_agg(distinct p.coverage) coverage,
    count(*) filter (where p.core_state<>'ready') pending
  from public.study_population(p_filters,array['all']) p join identities i on i.id=p.player_id
  left join public.metric_evidence e on (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.core_id)
    and e.metric_key='hands' and e.opportunity_key='player-hand' and p.core_state='ready'
  group by p.player_id
)
select i.id,i.alias,i.namespace,i.source_key,i.hero,h.recorded::text,h.eligible::text,h.first_seen,h.last_seen,
  h.modes,h.sources,h.coverage,h.pending::text
from identities i join history h on h.player_id=i.id
where (p_role is distinct from 'hero' or i.hero) and (p_role is distinct from 'opponent' or not i.hero)
order by
  case when p_sort='name' then lower(coalesce(i.alias,i.source_key)) end,
  case when p_sort='first' then h.first_seen end asc nulls last,
  case when p_sort='hands' then h.recorded end desc nulls last,
  case when p_sort='eligible' then h.eligible end desc nulls last,
  h.last_seen desc nulls last,i.id
offset greatest(0,least(p_offset,10000)) limit 26
$$;

create function public.study_hands(p_filters jsonb,p_subject text,p_offset integer)
returns table(hand_id uuid,revision_id uuid,native_id text,occurred_at timestamptz,seat_index smallint,"position" text,
  starting text,coverage text,mode text)
language sql stable security invoker set search_path='' as $$
select p.hand_id,p.revision_id,h.native_hand_id,p.occurred_at,p.seat_index,p.position,p.starting,p.coverage,p.mode
from public.study_population(p_filters,array[p_subject]) p join public.hands h on (h.owner_id,h.id)=(p.owner_id,p.hand_id)
where p_filters->>'relative' is null or p.advanced_state='ready' and exists(
  select 1 from public.metric_evidence e
  where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.advanced_id)
    and e.evidence_context->>'relative'=p_filters->>'relative' and e.evidence_context->>'street' in ('flop','turn','river')
    and (p_filters->>'street' is null or e.evidence_context->>'street'=p_filters->>'street')
)
order by p.occurred_at desc nulls last,p.hand_id,p.seat_index
offset greatest(0,least(p_offset,10000)) limit 25
$$;

revoke all on function public.study_population(jsonb,text[]),public.study_report(jsonb,text,text[],text[]),
  public.study_players(jsonb,text,text,text,integer),public.study_hands(jsonb,text,integer) from public,anon,authenticated;
grant execute on function public.study_population(jsonb,text[]),public.study_report(jsonb,text,text[],text[]),
  public.study_players(jsonb,text,text,text,integer),public.study_hands(jsonb,text,integer) to authenticated;
