-- Plan against the requested filters and sort instead of using one generic
-- execution plan for both a directory page and a contextual ranking.
create or replace function public.player_analytics_directory(
  p_filters jsonb,p_query text,p_role text,p_sort text,p_min integer,p_offset integer
) returns jsonb language plpgsql stable security invoker set search_path='' set jit=off
set plan_cache_mode=force_custom_plan as $$
begin
return (
with identities as materialized (
 select i.id,i.owner_id,i.alias,i.source_key,i.namespace,
   exists(select 1 from public.hero_mappings h where (h.owner_id,h.player_id)=(i.owner_id,i.id)) hero
 from public.player_identities i
 where i.owner_id=(select auth.uid())
 and (coalesce(p_query,'')='' or strpos(lower(concat_ws(' ',i.alias,i.source_key,i.namespace)),lower(left(p_query,100)))>0
   or exists(select 1 from public.player_source_identifiers si where (si.owner_id,si.player_id)=(i.owner_id,i.id)
     and strpos(lower(si.identifier),lower(left(p_query,100)))>0))
), requested as (
 select p_filters ?| array['pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage'] contextual,
        p_sort in ('vpip','pfr','three_bet','fold_to_three_bet','cbet_flop','af','wtsd','wsd') rate_sort
), scoped as materialized (
 select p.owner_id,p.hand_id,p.player_id,p.revision_id,p.seat_index,p.version_id core_id,av.id advanced_id,
   p.state core_state,coalesce(run.status,'pending') advanced_state,r.occurred_at
 from requested
 cross join lateral public.statistics_population('core-nlhe-1',(p_filters-'position')||'{"player":"all"}') p
 join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
 left join public.calculation_versions av on av.owner_id=p.owner_id and av.calculation_key='core_statistics' and av.version='advanced-nlhe-1'
 left join public.metric_revision_runs run on (run.owner_id,run.revision_id,run.calculation_version_id)=(p.owner_id,p.revision_id,av.id)
 left join lateral (
   select e.evidence_position,e.evidence_context
   from public.metric_evidence e
   where (requested.contextual or p_filters ? 'position') and run.status='ready'
     and (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,av.id)
     and e.metric_key='advanced_context' and e.opportunity_key='player-hand'
   offset 0
 ) ctx on true
 left join lateral (
   select coalesce(e.evidence_position,s.position,'unknown') position
   from public.hand_seats s
   left join lateral (
     select e.evidence_position from public.metric_evidence e
     where p.state='ready'
       and (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.version_id)
       and e.metric_key='hands' and e.opportunity_key='player-hand'
     offset 0
   ) e on true
   where p_filters ? 'position' and ctx.evidence_position is null
     and (s.owner_id,s.revision_id,s.seat_index)=(p.owner_id,p.revision_id,p.seat_index)
   offset 0
 ) seat on true
 where (p_filters->>'position' is null or coalesce(ctx.evidence_position,seat.position,'unknown')=p_filters->>'position')
 and (not requested.contextual or not exists (
   select 1 from jsonb_each_text(p_filters) f
   where f.key in ('pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage')
     and (ctx.evidence_context is null or coalesce(ctx.evidence_context->>f.key,'unknown') is distinct from f.value)
 ))
), population as materialized (
 select p.* from scoped p join identities i on i.id=p.player_id
 where (p_role is distinct from 'hero' or i.hero) and (p_role is distinct from 'opponent' or not i.hero)
   and (i.hero or public.player_study_identity(i.source_key))
), counted as materialized (
 select player_id,count(*) hands,max(occurred_at) last_seen,
 count(*) filter(where core_state<>'ready' or advanced_state<>'ready') incomplete
 from population group by player_id having count(*)>=greatest(0,least(p_min,100000))
), ranking as materialized (
 -- For a metric sort, rank by that metric alone. The display metrics only
 -- need to be read for the selected page.
 select p.player_id,sum(e.numerator)/nullif(sum(e.denominator),0) rate
 from requested
 join population p on requested.rate_sort
 cross join lateral (
   select e.numerator,e.denominator
   from public.metric_evidence e
   where (e.owner_id,e.revision_id,e.seat_index,e.metric_key)=(p.owner_id,p.revision_id,p.seat_index,p_sort)
     and e.calculation_version_id=case when p_sort in ('cbet_flop','wtsd','wsd') then p.advanced_id else p.core_id end
     and case when p_sort in ('cbet_flop','wtsd','wsd') then p.advanced_state else p.core_state end='ready'
     and e.eligibility='eligible' and e.exclusion_reason is null
     and (p_filters->>'sample'='descriptive' or e.coverage in ('complete_import','partial_import'))
   offset 0
 ) e
 group by p.player_id
), page as materialized (
 select c.*,i.alias,i.source_key,i.namespace,i.hero,
   row_number() over(order by ranking.rate desc nulls last,
     case when p_sort='name' then lower(coalesce(i.alias,i.source_key)) end,
     case when p_sort='recent' then c.last_seen end desc nulls last,c.hands desc,c.last_seen desc nulls last,c.player_id)
     - case when requested.rate_sort then 0 else greatest(0,least(p_offset,10000)) end row_no
 from requested cross join counted c join identities i on i.id=c.player_id
 left join ranking on ranking.player_id=c.player_id
 order by row_no
 offset greatest(0,least(p_offset,10000)) limit 26
), facts as materialized (
 select p.player_id,e.metric_key,sum(e.numerator) n,sum(e.denominator) d
 from page join population p using(player_id)
 cross join lateral (
   select e.metric_key,e.numerator,e.denominator
   from (values
     (p.core_id,p.core_state,array['vpip','pfr','three_bet','fold_to_three_bet','af']),
     (p.advanced_id,p.advanced_state,array['cbet_flop','wtsd','wsd'])
   ) versions(id,state,keys)
   join public.metric_evidence e
     on (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,versions.id)
    and e.metric_key=any(versions.keys)
   where versions.state='ready' and e.eligibility='eligible' and e.exclusion_reason is null
    and (p_filters->>'sample'='descriptive' or e.coverage in ('complete_import','partial_import'))
   offset 0
 ) e group by p.player_id,e.metric_key
), rates as (
 select player_id,jsonb_object_agg(metric_key,jsonb_build_object('n',n::text,'d',d::text)) rates
 from facts group by player_id
)
select jsonb_build_object(
 'total',(select count(*) from counted),
 'rows',coalesce((select jsonb_agg(to_jsonb(page)||jsonb_build_object('rates',coalesce(rates.rates,'{}')) order by row_no)
  from page left join rates using(player_id)),'[]'),
 'uncertain',(select count(*) from identities where not hero and not public.player_study_identity(source_key)))
);
end;
$$;
