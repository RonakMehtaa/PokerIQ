-- Source identifiers are labels, scoped to the owner and source namespace.
-- Explicit placeholders are not stable identities for longitudinal reports.
create function public.player_study_identity(p_key text)
returns boolean language sql immutable security invoker set search_path='' as $$
select coalesce(btrim(p_key)<>''
  and lower(btrim(p_key)) !~ '^(anonymous|anon|unknown|hidden|masked|player|seat|opponent)([ _#-]*[0-9]+)?$'
  and btrim(p_key) !~ '[*]{2,}' and btrim(p_key) !~ '^[?]+$',false)
$$;

create function public.player_analytics_directory(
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
), population as materialized (
 select p.*,i.hero
 from public.study_population(p_filters,array['all']) p
 join identities i on i.id=p.player_id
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
 join public.metric_evidence e on (e.owner_id,e.revision_id,e.seat_index)=(p.owner_id,p.revision_id,p.seat_index)
  and ((e.calculation_version_id=p.core_id and p.core_state='ready' and e.metric_key in ('vpip','pfr','three_bet','fold_to_three_bet','af'))
    or (e.calculation_version_id=p.advanced_id and p.advanced_state='ready' and e.metric_key in ('cbet_flop','wtsd','wsd')))
 where e.eligibility='eligible' and e.exclusion_reason is null
   and (p_filters->>'sample'='descriptive' or e.coverage in ('complete_import','partial_import'))
 group by p.player_id,e.metric_key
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

create function public.player_encounters(p_filters jsonb,p_player uuid,p_bucket text)
returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with base as materialized (
 select p.*, r.hero_seat, r.capacity, h.native_hand_id,
   v.numerator vp, hv.numerator hero_vp,
   s.numerator sd, hs.numerator hero_sd, n.numerator net
 from public.study_population(p_filters,array[p_player::text]) p
 join public.hands h on (h.owner_id,h.id,h.active_revision_id)=(p.owner_id,p.hand_id,p.revision_id)
 join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
 join public.hand_seats hero on (hero.owner_id,hero.revision_id,hero.seat_index)=(r.owner_id,r.id,r.hero_seat) and hero.dealt_in is true
 join public.hand_seats villain on (villain.owner_id,villain.revision_id,villain.seat_index)=(r.owner_id,r.id,p.seat_index) and villain.dealt_in is true
 join public.player_identities identity on (identity.owner_id,identity.id)=(p.owner_id,p.player_id)
 left join public.metric_evidence v on (v.owner_id,v.revision_id,v.seat_index,v.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.core_id)
   and p.core_state='ready' and v.metric_key='vpip' and v.opportunity_key='player-hand' and v.eligibility='eligible'
 left join public.metric_evidence hv on (hv.owner_id,hv.revision_id,hv.seat_index,hv.calculation_version_id)=(p.owner_id,p.revision_id,r.hero_seat,p.core_id)
   and p.core_state='ready' and hv.metric_key='vpip' and hv.opportunity_key='player-hand' and hv.eligibility='eligible'
 left join public.metric_evidence n on (n.owner_id,n.revision_id,n.seat_index,n.calculation_version_id)=(p.owner_id,p.revision_id,r.hero_seat,p.core_id)
   and p.core_state='ready' and n.metric_key='net' and n.opportunity_key='player-hand' and n.eligibility='eligible'
 left join public.metric_evidence s on (s.owner_id,s.revision_id,s.seat_index,s.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.advanced_id)
   and p.advanced_state='ready' and s.metric_key='showdowns' and s.opportunity_key='player-hand' and s.eligibility='eligible'
 left join public.metric_evidence hs on (hs.owner_id,hs.revision_id,hs.seat_index,hs.calculation_version_id)=(p.owner_id,p.revision_id,r.hero_seat,p.advanced_id)
   and p.advanced_state='ready' and hs.metric_key='showdowns' and hs.opportunity_key='player-hand' and hs.eligibility='eligible'
 where p.owner_id=(select auth.uid()) and r.status='complete' and r.hero_seat<>p.seat_index
   and public.player_study_identity(identity.source_key)
), classified as materialized (
 select b.*,greatest(pot.largest,ledger.largest) largest from base b left join lateral (
   select max(g.count) largest from (
     select count(*) count from public.pots p join public.pot_eligibility e
       on (e.owner_id,e.revision_id,e.pot_id)=(p.owner_id,p.revision_id,p.id)
     where (p.owner_id,p.revision_id)=(b.owner_id,b.revision_id)
       and p.eligibility_known and p.attribution in ('observed','derived') and p.gross>0
     group by p.id having bool_or(e.seat_index=b.hero_seat) and bool_or(e.seat_index=b.seat_index)
   ) g
 ) pot on true
 left join lateral (
   -- Reconciled ledger evidence covers ordinary exports that omit eligibility.
   -- The lowest positive pot layer contains every non-folded net contributor.
   select count(*) largest from (
     select e.seat_index
     from public.hand_events e
     where (e.owner_id,e.revision_id)=(b.owner_id,b.revision_id) and e.seat_index is not null
     group by e.seat_index
     having not bool_or(e.kind='fold') and sum(coalesce(e.contributed,0)::numeric-coalesce(e.returned,0))>0
   ) remaining
   having bool_or(remaining.seat_index=b.hero_seat) and bool_or(remaining.seat_index=b.seat_index)
 ) ledger on b.net is not null and pot.largest is null
), tagged as materialized (
 select b.*,bucket from classified b cross join lateral (values
 ('table',true),('voluntary',vp>0 and hero_vp>0),('shared',largest>=2),
 ('heads_up',largest=2),('multiway',largest>2),('showdown',largest>=2 and sd>0 and hero_sd>0)
 ) c(bucket,recorded) where c.recorded
), summaries as (
 select bucket,count(*) hands from tagged group by bucket
), units as (
 select bucket,unit,count(net) reconciled,sum(net)::text net,
   count(net) filter(where mode='cash' and big_blind>0) bb_hands
 from tagged where unit is not null group by bucket,unit
), exact_blinds as (
 select bucket,unit,big_blind,sum(net)::text net
 from tagged where unit is not null and mode='cash' and big_blind>0 and net is not null
 group by bucket,unit,big_blind
), composition as (
 select array_agg(distinct mode) modes,array_agg(distinct capacity order by capacity) capacities from base
)
select jsonb_build_object(
 'summary',coalesce((select jsonb_agg(to_jsonb(summaries)) from summaries),'[]'),
 'financial',coalesce((select jsonb_agg(to_jsonb(units)||jsonb_build_object('bb_groups',coalesce((
    select jsonb_agg(jsonb_build_object('blind',e.big_blind::text,'net',e.net) order by e.big_blind)
    from exact_blinds e where (e.bucket,e.unit)=(units.bucket,units.unit)
  ),'[]'))) from units where reconciled>0),'[]'),
 'context',(select to_jsonb(composition) from composition),
 'examples',coalesce((select jsonb_agg(to_jsonb(example)) from (
   select hand_id,revision_id,native_hand_id,occurred_at from tagged where bucket=p_bucket
   order by occurred_at desc nulls last,hand_id limit 12
 ) example),'[]')
)
$$;
revoke all on function public.player_study_identity(text),public.player_analytics_directory(jsonb,text,text,text,integer,integer),public.player_encounters(jsonb,uuid,text) from public,anon;
grant execute on function public.player_study_identity(text),public.player_analytics_directory(jsonb,text,text,text,integer,integer),public.player_encounters(jsonb,uuid,text) to authenticated;
