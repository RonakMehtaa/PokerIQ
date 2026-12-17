-- A paged, owner-scoped queue for an existing evidence metric. Fingerprint the
-- entire matching set before paging so off-page revisions can stale a saved topic.
create function public.historical_study_queue(
  p_version text,p_filters jsonb,p_metric text,p_bucket text,p_sort text,
  p_review text,p_offset integer,p_limit integer
) returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with matches as materialized (
  select hand_id,revision_id,min(supporting_sequences[1]) anchor,
    md5(string_agg(concat_ws(':',seat_index,opportunity_key,numerator,denominator,outcome,supporting_sequences),
      ',' order by seat_index,opportunity_key)) evidence
  from public.statistics_drill_matches(p_version,
    (p_filters-'player'-'includeIncompleteImports')||'{"player":"hero"}'::jsonb,p_metric,p_bucket)
  group by hand_id,revision_id
), matched as materialized (
  select m.*,r.occurred_at,h.native_hand_id,
    review.reviewed_at is not null reviewed,
    case when r.currency is not null then r.currency||':'||r.minor_scale else 'chips:'||r.tournament_id end unit,
    net.numerator::text net,
    case when r.currency is not null then net.numerator/nullif(r.big_blind,0) end net_bb,
    case when r.currency is not null then net.numerator/nullif(r.big_blind,0)
      when p_filters->>'scopeUnit'='chips:'||r.tournament_id then net.numerator end magnitude,
    case when e.kind in ('call','all_in') then e.contributed::numeric/nullif(r.big_blind,0) end call_bb
  from matches m
  join public.hands h on h.owner_id=(select auth.uid()) and h.id=m.hand_id and h.active_revision_id=m.revision_id
  join public.hand_revisions r on (r.owner_id,r.id)=(h.owner_id,m.revision_id) and r.status='complete'
  left join public.hand_study_reviews review on (review.owner_id,review.revision_id)=(h.owner_id,r.id)
  left join public.calculation_versions v on v.owner_id=h.owner_id and v.calculation_key='core_statistics' and v.version='core-nlhe-1'
  left join public.metric_evidence net on (net.owner_id,net.revision_id,net.seat_index,net.calculation_version_id)=(h.owner_id,r.id,r.hero_seat,v.id)
    and net.metric_key='net' and net.opportunity_key='player-hand' and net.eligibility='eligible'
  left join public.hand_events e on (e.owner_id,e.revision_id,e.sequence)=(h.owner_id,r.id,m.anchor)
  where p_filters->>'studyOpener' is null or p_filters->>'studyOpener'=(
    select coalesce(pr.evidence_position,seat.position) from public.hand_events action
    join public.hand_seats seat on (seat.owner_id,seat.revision_id,seat.seat_index)=(action.owner_id,action.revision_id,action.seat_index)
    left join public.metric_evidence pr on (pr.owner_id,pr.revision_id,pr.seat_index,pr.calculation_version_id)=(seat.owner_id,seat.revision_id,seat.seat_index,v.id)
      and pr.metric_key='hands' and pr.opportunity_key='player-hand'
    where (action.owner_id,action.revision_id)=(h.owner_id,r.id) and action.street='preflop' and action.kind='raise'
      and (m.anchor is null or action.sequence<m.anchor)
    order by action.sequence limit 1
  )
), numbered as (
  select m.*,row_number() over (
    order by case when p_sort='call' then call_bb end desc nulls last,
      case when p_sort='magnitude' then abs(magnitude) end desc nulls last,
      case when p_sort='wins' then magnitude end desc nulls last,
      case when p_sort='losses' then magnitude end asc nulls last,
      occurred_at desc nulls last,hand_id)-1 idx
  from matched m
  where (p_review is distinct from 'reviewed' or reviewed)
    and (p_review is distinct from 'remaining' or not reviewed)
    and (p_sort is distinct from 'wins' or magnitude>0)
    and (p_sort is distinct from 'losses' or magnitude<0)
), page as (
  select * from numbered order by idx
  offset greatest(0,least(p_offset,1000000)) limit greatest(0,least(p_limit,24))
)
select jsonb_build_object(
  'total',(select count(*) from numbered),
  'reviewed',(select count(*) from numbered where reviewed),
  'fingerprint',(select md5(coalesce(string_agg(concat_ws(':',revision_id,evidence,net,unit),',' order by hand_id),'')) from matched),
  'financial',coalesce((select jsonb_agg(to_jsonb(tally) order by unit) from (
    select unit,count(*) hands,sum(net::numeric)::text net,sum(net_bb)::text net_bb,count(net_bb) bb_hands
    from numbered where net is not null and unit is not null group by unit
  ) tally),'[]'),
  'rows',coalesce((select jsonb_agg(jsonb_build_object('hand_id',hand_id,'revision_id',revision_id,
    'idx',idx,'anchor',anchor,'native_hand_id',native_hand_id,'occurred_at',occurred_at,
    'session_name',null,'reviewed',reviewed,'unit',unit,'net',net) order by idx) from page),'[]')
)
$$;
revoke all on function public.historical_study_queue(text,jsonb,text,text,text,text,integer,integer) from public,anon;
grant execute on function public.historical_study_queue(text,jsonb,text,text,text,text,integer,integer) to authenticated;
