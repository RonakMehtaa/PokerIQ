-- Preserve scoped counts while limiting metric reads to indexed seat/version keys.
create or replace function public.player_analytics_directory(
  p_filters jsonb,p_query text,p_role text,p_sort text,p_min integer,p_offset integer
) returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with identities as materialized (
 select i.id,i.owner_id,i.alias,i.source_key,i.namespace,
   exists(select 1 from public.hero_mappings h where (h.owner_id,h.player_id)=(i.owner_id,i.id)) hero
 from public.player_identities i
 where i.owner_id=(select auth.uid())
 and (coalesce(p_query,'')='' or strpos(lower(concat_ws(' ',i.alias,i.source_key,i.namespace)),lower(left(p_query,100)))>0
   or exists(select 1 from public.player_source_identifiers si where (si.owner_id,si.player_id)=(i.owner_id,i.id)
     and strpos(lower(si.identifier),lower(left(p_query,100)))>0))
), requested as (
 select p_filters ?| array['position','pot','tableSize','flopPlayers','flopCohort','flopPosition','aggressor','depth','starting','cardCoverage'] contextual
), scoped as materialized (
 -- The common listing only needs active seat membership and version status.
 select p.owner_id,p.hand_id,p.player_id,p.revision_id,p.seat_index,p.core_id,p.advanced_id,p.core_state,p.advanced_state,p.occurred_at
 from requested cross join lateral public.study_population(p_filters,array['all']) p where requested.contextual
 union all
 select p.owner_id,p.hand_id,p.player_id,p.revision_id,p.seat_index,p.version_id,av.id,p.state,coalesce(run.status,'pending'),r.occurred_at
 from requested cross join lateral public.statistics_population('core-nlhe-1',p_filters||'{"player":"all"}') p
 join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
 left join public.calculation_versions av on av.owner_id=p.owner_id and av.calculation_key='core_statistics' and av.version='advanced-nlhe-1'
 left join public.metric_revision_runs run on (run.owner_id,run.revision_id,run.calculation_version_id)=(p.owner_id,p.revision_id,av.id)
 where not requested.contextual
), population as materialized (
 select p.* from scoped p join identities i on i.id=p.player_id
 where (p_role is distinct from 'hero' or i.hero) and (p_role is distinct from 'opponent' or not i.hero)
   and (i.hero or public.player_study_identity(i.source_key))
), counted as materialized (
 select player_id,count(*) hands,max(occurred_at) last_seen,
 count(*) filter(where core_state<>'ready' or advanced_state<>'ready') incomplete
 from population group by player_id having count(*)>=greatest(0,least(p_min,100000))
), visible as materialized (
 select c.* from counted c join identities i on i.id=c.player_id
 order by case when p_sort='name' then lower(coalesce(i.alias,i.source_key)) end,
   case when p_sort='recent' then c.last_seen end desc nulls last,c.hands desc,c.last_seen desc nulls last,c.player_id
 offset case when p_sort in ('vpip','pfr','three_bet','fold_to_three_bet','cbet_flop','af','wtsd','wsd') then 0 else greatest(0,least(p_offset,10000)) end
 limit case when p_sort in ('vpip','pfr','three_bet','fold_to_three_bet','cbet_flop','af','wtsd','wsd') then null else 26 end
), facts as materialized (
 select p.player_id,e.metric_key,sum(e.numerator) n,sum(e.denominator) d
 from visible v join population p using(player_id)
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
), page as (
 select v.*,i.alias,i.source_key,i.namespace,i.hero,
   row_number() over(order by f.n/nullif(f.d,0) desc nulls last,
     case when p_sort='name' then lower(coalesce(i.alias,i.source_key)) end,
     case when p_sort='recent' then v.last_seen end desc nulls last,v.hands desc,v.last_seen desc nulls last,v.player_id) row_no
 from visible v join identities i on i.id=v.player_id
 left join facts f on f.player_id=v.player_id and f.metric_key=p_sort
 order by row_no
 offset case when p_sort in ('vpip','pfr','three_bet','fold_to_three_bet','cbet_flop','af','wtsd','wsd') then greatest(0,least(p_offset,10000)) else 0 end limit 26
)
select jsonb_build_object(
 'total',(select count(*) from counted),
 'rows',coalesce((select jsonb_agg(to_jsonb(page)||jsonb_build_object('rates',coalesce((
  select jsonb_object_agg(metric_key,jsonb_build_object('n',n::text,'d',d::text)) from facts f where f.player_id=page.player_id
 ),'{}')) order by row_no) from page),'[]'),
 'uncertain',(select count(*) from identities where not hero and not public.player_study_identity(source_key)))
$$;
