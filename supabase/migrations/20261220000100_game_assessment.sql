-- Reuse the mutually exclusive M12.6 classification without constructing full report facts.
create function public.poker_primary_preflop_action(p_facts jsonb)
returns text language sql immutable security invoker as $$
select case
   when (p_facts->'_evidence'->'four_bet'->>'n')::numeric>0 then 'four_bet'
   when (p_facts->'_evidence'->'cold_four_bet'->>'n')::numeric>0 then 'four_bet'
   when (p_facts->'_evidence'->'three_bet'->>'n')::numeric>0 then 'three_bet'
   when p_facts->>'core_state'='pending' or p_facts->>'advanced_state'='pending' then 'pending'
   when (p_facts->'_evidence'->'limp_call'->>'n')::numeric>0 then 'limp_call'
   when (p_facts->'_evidence'->'sb_call_steal'->>'n')::numeric>0 or (p_facts->'_evidence'->'bb_call_steal'->>'n')::numeric>0 then 'blind_call'
   when (p_facts->'_evidence'->'cold_call'->>'n')::numeric>0 then 'cold_call'
   when (p_facts->'_evidence'->'rfi'->>'n')::numeric>0 then 'open_raise'
   when (p_facts->'_evidence'->'open_limp'->>'n')::numeric>0 then 'open_limp'
   when (p_facts->'_evidence'->'vpip'->>'n')::numeric>0 then 'other_voluntary'
   when (p_facts->'_evidence'->'vpip'->>'n')::numeric=0 then 'no_voluntary_entry' end
$$;
revoke all on function public.poker_primary_preflop_action(jsonb) from public,anon;
grant execute on function public.poker_primary_preflop_action(jsonb) to authenticated;

create or replace function public.ready_report_facts(p_revision uuid,p_facts jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
select p_facts || jsonb_build_object(
 'preflop_action',public.poker_primary_preflop_action(p_facts),
 'blind_response',case
   when coalesce((p_facts->'_evidence'->'sb_raise_steal'->>'n')::numeric,(p_facts->'_evidence'->'bb_raise_steal'->>'n')::numeric)>0 then 'raise'
   when coalesce((p_facts->'_evidence'->'sb_call_steal'->>'n')::numeric,(p_facts->'_evidence'->'bb_call_steal'->>'n')::numeric)>0 then 'call'
   when coalesce((p_facts->'_evidence'->'sb_fold_steal'->>'n')::numeric,(p_facts->'_evidence'->'bb_fold_steal'->>'n')::numeric)>0 then 'fold' end,
 'opener_position',first_raise.position,
 'open_size',case when first_raise.size is null then null when first_raise.size<2.5 then 'under2_5' when first_raise.size<3.5 then '2_5to3_5' else '3_5plus' end,
 'pot_size',case when pot.value is null then null when pot.value<10 then 'under10' when pot.value<25 then '10to25' when pot.value<50 then '25to50' when pot.value<100 then '50to100' else '100plus' end,
 'spr_band',case when spr.value is null then null when spr.value<2 then 'under2' when spr.value<5 then '2to5' when spr.value<10 then '5to10' else '10plus' end,
 'blind_size',split_part(p_facts->>'stakes','/',2),'small_blind',split_part(p_facts->>'stakes','/',1),
 'batch',coalesce(batches.ids,'[]'))
from lateral (select (p_facts->>'pot_bb')::numeric value) pot
cross join lateral (select (p_facts->>'spr')::numeric value) spr
left join lateral (
 select coalesce(e.evidence_position,s.position) position,
   a.raise_to::numeric/nullif((p_facts->>'blind')::numeric,0) size
 from public.hand_events a join public.hand_seats s on (s.owner_id,s.revision_id,s.seat_index)=(a.owner_id,a.revision_id,a.seat_index)
 left join public.calculation_versions v on v.owner_id=a.owner_id and v.calculation_key='core_statistics' and v.version='core-nlhe-1'
 left join public.metric_evidence e on (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(a.owner_id,a.revision_id,a.seat_index,v.id)
   and e.metric_key='hands' and e.opportunity_key='player-hand'
 where a.owner_id=(select auth.uid()) and a.revision_id=p_revision and a.street='preflop' and a.kind='raise'
   and a.raise_to>0 and p_facts->>'pot' is not null and jsonb_typeof(p_facts->'_actions')='array'
 order by a.sequence limit 1
) first_raise on true
left join lateral (
 select jsonb_agg(distinct f.batch_id) ids
 from public.hand_revisions rev join public.source_records sr on (sr.owner_id,sr.hand_id)=(rev.owner_id,rev.hand_id)
 join public.import_file_records r on (r.owner_id,r.source_record_id)=(sr.owner_id,sr.id)
 join public.import_batch_files f on (f.owner_id,f.id)=(r.owner_id,r.file_id)
 where rev.owner_id=(select auth.uid()) and rev.id=p_revision and r.status in ('accepted','partial','duplicate')
) batches on true
$$;

-- Extend the compact analytical read for the historical assessment; existing comparison calls retain their original overload.
create or replace function public.poker_comparison_membership(p_a jsonb,p_b jsonb,p_cash boolean,p_assessment boolean)
returns table(hand_id uuid,revision_id uuid,facts jsonb,a boolean,b boolean)
language sql stable security invoker set search_path='' set jit=off as $$
with scope as materialized (
 select p_a->'filter' fa,p_b->'filter' fb,
   concat(p_a->'filter',p_b->'filter')~'"field": "batch"' needs_batch,
   p_assessment and concat(p_a->'filter',p_b->'filter')~'"field": "position"' needs_position,
   (select j->'values' from jsonb_array_elements(p_a#>'{filter,nodes}') j
    where p_a#>>'{filter,join}'='and' and p_a#>>'{filter,not}' is distinct from 'true' and j->>'field'='scope_day' and j->>'op'='range' limit 1) dates_a,
   (select j->'values' from jsonb_array_elements(p_b#>'{filter,nodes}') j
    where p_b#>>'{filter,join}'='and' and p_b#>>'{filter,not}' is distinct from 'true' and j->>'field'='scope_day' and j->>'op'='range' limit 1) dates_b,
   (select j->'values' from jsonb_array_elements(p_a#>'{filter,nodes}') j
    where p_a#>>'{filter,join}'='and' and p_a#>>'{filter,not}' is distinct from 'true' and j->>'field'='session_id' and j->>'op' in ('eq','in') limit 1) ids_a,
   (select j->'values' from jsonb_array_elements(p_b#>'{filter,nodes}') j
    where p_b#>>'{filter,join}'='and' and p_b#>>'{filter,not}' is distinct from 'true' and j->>'field'='session_id' and j->>'op' in ('eq','in') limit 1) ids_b
), narrowed as materialized (
 select x.*,recorded.scope_date from public.statistics_active_hands x
 join public.hand_revisions r on (r.owner_id,r.id)=(x.owner_id,x.revision_id) and r.status='complete' and r.sealed
 cross join scope
 cross join lateral (
   select coalesce(x.occurred_at at time zone 'UTC',public.poker_recorded_clock(x.observed_metadata->>'sourceTimestamp'))::date::text as scope_date
 ) recorded
 where x.owner_id=(select auth.uid()) and (not p_cash or x.mode='cash')
   and ((scope.dates_a is null or recorded.scope_date between scope.dates_a->>0 and scope.dates_a->>1)
     and (scope.ids_a is null or scope.ids_a ? x.session_id::text)
     or scope.fb is not null
     and (scope.dates_b is null or recorded.scope_date between scope.dates_b->>0 and scope.dates_b->>1)
     and (scope.ids_b is null or scope.ids_b ? x.session_id::text))
), picked as materialized (
 select x.*,hero.position,base.j,matched.ma,matched.mb
 from narrowed x
 left join public.hand_seats hero on (hero.owner_id,hero.revision_id,hero.seat_index)=(x.owner_id,x.revision_id,x.hero_seat)
 cross join scope
 left join lateral (
   select e.evidence_position position from public.calculation_versions v
   join public.metric_evidence e on (e.owner_id,e.calculation_version_id)=(v.owner_id,v.id)
   where scope.needs_position and v.owner_id=x.owner_id and v.calculation_key='core_statistics'
     and v.version='core-nlhe-1' and (e.revision_id,e.seat_index)=(x.revision_id,x.hero_seat)
     and e.metric_key='hands' and e.opportunity_key='player-hand'
   offset 0
 ) observed on true
 left join lateral (
   select jsonb_agg(distinct f.batch_id) ids
   from public.source_records sr
   join public.import_file_records fr on (fr.owner_id,fr.source_record_id)=(sr.owner_id,sr.id)
   join public.import_batch_files f on (f.owner_id,f.id)=(fr.owner_id,fr.file_id)
   where scope.needs_batch and sr.owner_id=x.owner_id and sr.hand_id=x.hand_id
    and fr.status in ('accepted','partial','duplicate','rejected')
   offset 0
 ) batches on true
 cross join lateral (
   select jsonb_build_object('scope_day',x.scope_date,
     'occurred_at',to_char(x.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
     'latest_session',case when x.session_id=(select public.poker_latest_analytical_session()) then 'yes' end,
     'session_id',x.session_id,'hero_id',hero.player_id,
     'position',case when scope.needs_position then coalesce(observed.position,hero.position,'unknown') end,'batch',coalesce(batches.ids,'[]'),
     'mode',x.mode,'source',x.source_kind,'currency',x.currency,'coverage',x.coverage,
     'unit',case when x.currency is not null then x.currency||':'||x.minor_scale else 'chips:'||x.tournament_id end,
     'table_size',x.capacity,'stakes',x.small_blind::text||'/'||x.big_blind::text,
     'small_blind',x.small_blind::text,'blind_size',x.big_blind::text,'blind',x.big_blind::text) j
   offset 0
 ) base
 cross join lateral (
   select public.analysis_matches(base.j,scope.fa) is true ma,
     scope.fb is not null and public.analysis_matches(base.j,scope.fb) is true mb
   offset 0
 ) matched
 where matched.ma or matched.mb
 limit 15001
)
select p.hand_id,p.revision_id,p.j||jsonb_build_object(
   'native_id',h.native_hand_id,'session_name',s.label,'position',coalesce(nullif(ctx.evidence_position,'unknown'),p.position),
   'depth',nullif(ctx.evidence_context->>'depth','unknown'),'net',e.items->'net'->>'n',
   'adjusted',case when e.items->'net'->>'n' is not null then
      ((e.items->'net'->>'n')::numeric+coalesce(award.delta_micro/1000000,0))::text end,
   'adjustment',(award.delta_micro/1000000)::text,
   'adjustment_status',case
     when ar.status='ready' and award.net is null then 'excluded'
     when ar.status is not null then ar.status
     when p_assessment then 'ordinary'
     when exists(select 1 from public.hand_events he
          where (he.owner_id,he.revision_id)=(p.owner_id,p.revision_id) and (he.kind='all_in' or he.all_in)) then 'pending'
     else 'ordinary' end,
   'preflop_action',null,
   'pot', nullif(ctx.evidence_context->>'pot','unknown'),
   'assessment_opener',first_raise.position,
   'assessment_size',first_raise.size,
   'assessment_completed_session',s.ended_at>s.started_at,
   'blind_response',case
     when coalesce((e.items->'sb_raise_steal'->>'n')::numeric,(e.items->'bb_raise_steal'->>'n')::numeric)>0 then 'raise'
     when coalesce((e.items->'sb_call_steal'->>'n')::numeric,(e.items->'bb_call_steal'->>'n')::numeric)>0 then 'call'
     when coalesce((e.items->'sb_fold_steal'->>'n')::numeric,(e.items->'bb_fold_steal'->>'n')::numeric)>0 then 'fold' end,
   'showdown',case when (e.items->'showdowns'->>'n')::numeric>0 then 'showdown'
     when (e.items->'showdowns'->>'n')::numeric=0 then 'no-showdown' end,
   '_evidence',coalesce(e.items,'{}'),'core_state',coalesce(c.status,'pending'),'advanced_state',coalesce(v.status,'pending')
 ),p.ma,p.mb
from picked p
join public.hands h on (h.owner_id,h.id)=(p.owner_id,p.hand_id)
left join public.sessions s on (s.owner_id,s.id)=(p.owner_id,p.session_id)
left join public.calculation_versions cv on cv.owner_id=p.owner_id and cv.calculation_key='core_statistics' and cv.version='core-nlhe-1'
left join public.calculation_versions av on av.owner_id=p.owner_id and av.calculation_key='core_statistics' and av.version='advanced-nlhe-1'
left join public.metric_revision_runs c on (c.owner_id,c.revision_id,c.calculation_version_id)=(p.owner_id,p.revision_id,cv.id)
left join public.metric_revision_runs v on (v.owner_id,v.revision_id,v.calculation_version_id)=(p.owner_id,p.revision_id,av.id)
left join public.metric_evidence ctx on (ctx.owner_id,ctx.revision_id,ctx.seat_index,ctx.calculation_version_id)=(p.owner_id,p.revision_id,p.hero_seat,av.id)
 and ctx.metric_key='advanced_context' and ctx.opportunity_key='player-hand' and v.status='ready'
left join lateral (
 select jsonb_object_agg(k,jsonb_build_object('n',n::text,'d',d::text,'o',o::text,'anchor',anchor,'denominator_anchor',eligible_anchor)) items
 from (
   select m.metric_key k,sum(m.numerator) n,sum(m.denominator) d,sum(m.opportunities) o,
     min(m.supporting_sequences[1]) filter(where m.numerator<>0) anchor,min(m.supporting_sequences[1]) eligible_anchor
   from (values (cv.id,c.status,array['net','vpip','pfr','three_bet','fold_to_three_bet','afq','four_bet','cold_four_bet']),
                (av.id,v.status,array['rfi','cold_call','open_limp','limp_call','sb_raise_steal','bb_raise_steal','sb_call_steal','bb_call_steal',
                   'sb_fold_steal','bb_fold_steal','cbet_flop','wtsd','wsd','wwsf','showdowns'])) version(id,state,keys)
   join public.metric_evidence m on (m.owner_id,m.revision_id,m.seat_index,m.calculation_version_id)=(p.owner_id,p.revision_id,p.hero_seat,version.id)
     and m.metric_key=any(version.keys)
   where version.state='ready'
     and (p_assessment or m.metric_key not in ('four_bet','cold_four_bet','open_limp','limp_call'))
     and m.eligibility='eligible' and m.exclusion_reason is null group by m.metric_key
 ) facts
 offset 0
) e on true
left join lateral (
 select coalesce(nullif(actor_e.evidence_position,'unknown'),nullif(seat.position,'unknown')) position,
   case when he.raise_to::numeric/nullif(p.big_blind,0)<2.5 then 'under2_5'
        when he.raise_to::numeric/nullif(p.big_blind,0)<3.5 then '2_5to3_5'
        when p.big_blind>0 then '3_5plus' end size
 from public.hand_events he
 join public.hand_seats seat on (seat.owner_id,seat.revision_id,seat.seat_index)=(he.owner_id,he.revision_id,he.seat_index)
 left join public.metric_evidence actor_e on (actor_e.owner_id,actor_e.revision_id,actor_e.seat_index,actor_e.calculation_version_id)=(he.owner_id,he.revision_id,he.seat_index,cv.id)
   and actor_e.metric_key='hands' and actor_e.opportunity_key='player-hand'
 where p_assessment and c.status='ready' and v.status='ready'
   and nullif(ctx.evidence_context->>'pot','unknown') is not null
   and (e.items ? 'three_bet' or e.items ? 'sb_fold_steal' or e.items ? 'bb_fold_steal')
   and (he.owner_id,he.revision_id)=(p.owner_id,p.revision_id)
   and he.street='preflop' and he.kind='raise' and he.raise_to>0
 order by he.sequence limit 1
) first_raise on true
left join public.all_in_runs ar on (ar.owner_id,ar.revision_id,ar.engine,ar.definition)=(p.owner_id,p.revision_id,'nlhe-equity-1','all-in-nlhe-1')
left join public.all_in_awards award on (award.owner_id,award.revision_id,award.seat,award.engine,award.definition)
  =(ar.owner_id,ar.revision_id,p.hero_seat,ar.engine,ar.definition)
  and ar.status='ready' and award.net=(e.items->'net'->>'n')::numeric
$$;

revoke all on function public.poker_comparison_membership(jsonb,jsonb,boolean,boolean) from public,anon;
grant execute on function public.poker_comparison_membership(jsonb,jsonb,boolean,boolean) to authenticated;
create or replace function public.poker_comparison_membership(p_a jsonb,p_b jsonb,p_cash boolean)
returns table(hand_id uuid,revision_id uuid,facts jsonb,a boolean,b boolean)
language sql stable security invoker set search_path='' set jit=off as $$
  select * from public.poker_comparison_membership(p_a,p_b,p_cash,false)
$$;

create function public.poker_assessment_evidence(p_a jsonb,p_b jsonb default null)
returns jsonb language plpgsql stable security invoker set search_path='' set jit=off set work_mem='16MB' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if p_a is null or pg_column_size(p_a)+coalesce(pg_column_size(p_b),0)>12000 then
   raise exception 'Invalid assessment scope' using errcode='22023';
 end if;
 if exists(
   select 1 from (values(p_a),(p_b)) input(sample)
   where sample is not null and
   (sample->>'version' is distinct from '1' or not coalesce(sample->>'population' in ('representative','descriptive'),false)
    or not coalesce((sample->'filter')?'join',false)
    or public.analysis_validate_filter(sample->'filter')>24
    or (sample->'filter')::text ~ '"sequence"[[:space:]]*:'
    or exists(select from jsonb_path_query(sample->'filter','$.**.field') f where f#>>'{}' not in
     ('scope_day','latest_session','occurred_at','mode','source','currency','unit','table_size','session_id','hero_id','batch','small_blind','blind_size','position')))
 ) then raise exception 'Unsupported assessment scope' using errcode='22023'; end if;

 with members as materialized (
   select * from public.poker_comparison_membership(p_a,p_b,false,true)
 ), population as materialized (
   select hand_id,revision_id,facts,side,basis,
     facts->>'unit' unit,nullif(facts->>'position','unknown') pos,
     facts->>'session_id' session_id,(facts->>'net')::numeric net
   from members cross join lateral (
     select 'a' side,p_a->>'population' basis where a
     union all select 'b',p_b->>'population' where b
   ) sides
 ), readiness as (
   select side,count(*) selected,
     count(*) filter(where facts->>'coverage'<>'complete_import') selective,
     count(*) filter(where facts->>'core_state'='ready') core_ready,
     count(*) filter(where facts->>'advanced_state'='ready') advanced_ready,
     count(*) filter(where 'pending' in (facts->>'core_state',facts->>'advanced_state')) pending,
     count(*) filter(where 'failed' in (facts->>'core_state',facts->>'advanced_state')) failed,
     count(distinct session_id) filter(where facts->>'assessment_completed_session'='true') completed_sessions
   from population group by side
 ), group_sizes as (
   select side,dimension,context,count(*) selected,
     count(*) filter (where facts->>'core_state'='pending') core_pending,
     count(*) filter (where facts->>'advanced_state'='pending') advanced_pending
   from population p cross join lateral (values ('overall',null::text),('position',p.pos),
      ('pot',p.facts->>'pot'),('opener',case when p.pos is not null and p.facts->>'assessment_opener' is not null then
        concat_ws('|',p.pos,p.facts->>'assessment_opener',coalesce(p.facts->>'assessment_size','?'),coalesce(p.facts->>'depth','?')) end)
   ) g(dimension,context)
   where dimension='overall' or context is not null
   group by side,dimension,context
 ), observations as (
   select side,dimension,context,k.metric,r.n,r.d,session_id,
     hand_id::text||'/'||revision_id::text||'/'||coalesce(r.anchor::text,'') success_id,
     hand_id::text||'/'||revision_id::text||'/'||coalesce(r.denominator_anchor::text,'') eligible_id
   from population p
   cross join lateral jsonb_object_keys(p.facts->'_evidence') k(metric)
   cross join lateral public.analysis_metric(p.facts,k.metric,p.basis) r
   cross join lateral (
      select 'overall' dimension,null::text context
      union all select 'position',pos where pos is not null
      union all select 'opener',concat_ws('|',pos,p.facts->>'assessment_opener',
        coalesce(p.facts->>'assessment_size','?'),coalesce(p.facts->>'depth','?'))
        where pos is not null and p.facts->>'assessment_opener' is not null
          and (k.metric='three_bet' or k.metric like '%_steal')
      union all select 'pot',p.facts->>'pot' where p.facts->>'pot' is not null
        and k.metric in ('wtsd','wsd','wwsf','afq','cbet_flop')
   ) g
   where (p.basis='descriptive' or p.facts->>'coverage'='complete_import') and r.d>0
     and k.metric in ('vpip','pfr','rfi','cold_call','open_limp','three_bet','fold_to_three_bet',
       'sb_fold_steal','sb_call_steal','sb_raise_steal','bb_fold_steal','bb_call_steal','bb_raise_steal',
       'wtsd','wsd','wwsf','afq','cbet_flop')
 ), weighted as (
   select side,dimension,context,metric,sum(n)::text n,sum(d)::text d,
     count(distinct session_id) filter(where n>0) recurring,
     min(success_id) filter(where n>0) success,
     min(eligible_id) filter(where d>n) other
   from observations group by side,dimension,context,metric
 ), rates as (
   select w.*,g.selected,
     case when w.metric in ('vpip','pfr','three_bet','fold_to_three_bet','afq') then g.core_pending else g.advanced_pending end pending
   from weighted w join group_sizes g on (w.side,w.dimension)=(g.side,g.dimension)
     and w.context is not distinct from g.context
 ), classified as (
   select p.*, case when facts->>'mode'='cash' then net/nullif((facts->>'blind')::numeric,0) end net_bb,
     public.poker_primary_preflop_action(facts) preflop
   from population p where net is not null and unit is not null
 ), financial as (
   select side,unit,dimension,context,count(*) covered,sum(net)::text net,sum(net_bb)::text net_bb,count(net_bb) bb_hands,
     count(*) filter(where net<0) losses,sum(-net) filter(where net<0)::text gross_losses,
     max(-net) filter(where net<0)::text largest_loss,
     sum((facts->>'adjustment')::numeric)::text adjustment,count(facts->>'adjustment') adjusted_hands,
     min(hand_id::text||'/'||revision_id::text||'/') filter(where net<0) loss_hand,
     min(hand_id::text||'/'||revision_id::text||'/') filter(where net>0) win_hand
   from classified cross join lateral (values
     ('overall',null::text),('position',pos),('pot',facts->>'pot'),
     ('preflop_action',preflop),('showdown',facts->>'showdown')
   ) g(dimension,context)
   group by side,unit,dimension,context
 ), mixes as (
   select side,dimension,context,count(*) hands
   from population cross join lateral (values
     ('position',pos),('stake',concat(unit,' ',facts->>'stakes')),('table capacity',facts->>'table_size'),
     ('game format',facts->>'mode'),('stack depth',facts->>'depth'),('source',facts->>'source')
   ) g(dimension,context)
   group by side,dimension,context
 )
 select jsonb_build_object(
   'over_limit',(select count(*) from members)>15000,
   'overlap',(select count(*) from members where a and b),
   'samples',coalesce((select jsonb_object_agg(side,to_jsonb(r)-'side') from readiness r),'{}'),
   'rates',coalesce((select jsonb_agg(to_jsonb(r) order by side,dimension,context,metric) from rates r),'[]'),
   'financial',coalesce((select jsonb_agg(to_jsonb(f) order by side,dimension,context,unit) from financial f),'[]'),
   'mix',coalesce((select jsonb_agg(to_jsonb(m) order by side,dimension,context) from mixes m),'[]')
 ) into result;
 if result->>'over_limit'='true' then
   raise exception 'Assessment covers at most 15,000 matching hands. Choose shorter dates or sessions.' using errcode='54000';
 end if;
 return result;
end;
$$;
revoke all on function public.poker_assessment_evidence(jsonb,jsonb) from public,anon;
grant execute on function public.poker_assessment_evidence(jsonb,jsonb) to authenticated;
