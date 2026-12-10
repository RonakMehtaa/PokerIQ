-- Reporting reads preserve both existing evidence versions and the live settings ledger.
create function public.finance_minor(p_value text,p_scale integer)
returns numeric language sql immutable strict security invoker set search_path='' as $$
select case when p_scale between 0 and 6 and p_value ~ '^-?[0-9]{1,19}(\.[0-9]{1,6})?$'
  and length(split_part(p_value,'.',2))<=p_scale
  then trunc(p_value::numeric * power(10::numeric,p_scale)) end
$$;
create function public.finance_bounds(p_filters jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
select jsonb_strip_nulls((p_filters - 'from' - 'through')||jsonb_build_object(
 'from',nullif(p_filters->>'start','')::date::timestamp at time zone coalesce(p_filters->>'zone','UTC'),
 'through',nullif(p_filters->>'end','')::date::timestamp at time zone coalesce(p_filters->>'zone','UTC')))
$$;
create function public.finance_sessions(p_filters jsonb)
returns table(id uuid,label text,mode text,source text,started_at timestamptz,ended_at timestamptz,day text,
  unit text,stake text,sec bigint,invested numeric,returned numeric,before numeric,net numeric,
  expenses numeric,tips numeric,rewards numeric,fees numeric,bounties numeric,refunds numeric,
  recorded bigint,eligible bigint,coverage text[],settings jsonb,status text)
language sql stable security invoker set search_path='' as $$
with f as (select public.finance_bounds(p_filters) b), base as materialized (
  select s.*,ld.settings j,coalesce(s.ended_at,s.started_at) occurred,
    coalesce(ld.settings->>'currency',s.currency) code,
    coalesce((ld.settings->>'scale')::int,s.minor_scale) scale,
    case when s.namespace='live-logger' then 'live' else 'online' end origin
  from public.sessions s left join public.live_session_details ld on (ld.owner_id,ld.session_id)=(s.owner_id,s.id)
  cross join f where s.owner_id=(select auth.uid())
    and (nullif(f.b->>'mode','') is null or s.mode::text=f.b->>'mode')
    and (nullif(f.b->>'source','') is null or case f.b->>'source'
      when 'live' then s.namespace='live-logger' when 'online' then s.namespace<>'live-logger'
      when 'import' then s.namespace<>'live-logger' else false end)
    and (nullif(f.b->>'session','') is null or s.id::text=f.b->>'session')
    and (nullif(f.b->>'venue','') is null or coalesce(s.label,s.namespace)=f.b->>'venue')
    and (nullif(f.b->>'q','') is null or strpos(lower(concat_ws(' ',s.label,s.namespace,ld.settings->>'notes')),lower(left(f.b->>'q',100)))>0)
    and (f.b->>'from' is null or coalesce(s.ended_at,s.started_at)>=(f.b->>'from')::timestamptz)
    and (f.b->>'through' is null or coalesce(s.ended_at,s.started_at)<(f.b->>'through')::timestamptz)
), hand_count as (
  select b.id,count(*) recorded,count(*) filter(where h.eligibility='eligible' and h.exclusion_reason is null
    and h.coverage in ('complete_import','partial_import')) eligible,
    array_agg(distinct coalesce(o.coverage,case when b.namespace='live-logger' then 'partial_live_note'
      when r.origin='import' and r.status='complete' then 'complete_import' when r.origin='import' then 'partial_import'
      when r.status='complete' then 'complete_manual' else 'partial_manual' end)) coverage,
    case when count(distinct (r.small_blind,r.big_blind))=1 then min(r.small_blind) end sm,
    case when count(distinct (r.small_blind,r.big_blind))=1 then min(r.big_blind) end bb
  from base b join public.session_hand_memberships m on (m.owner_id,m.session_id)=(b.owner_id,b.id)
  join public.hands ah on (ah.owner_id,ah.id)=(m.owner_id,m.hand_id)
  join public.hand_revisions r on (r.owner_id,r.id)=(ah.owner_id,ah.active_revision_id)
  left join lateral (select v.coverage from public.live_hand_observations v
    where (v.owner_id,v.hand_id)=(ah.owner_id,ah.id) order by v.created_at,v.id limit 1) o on true
  left join public.calculation_versions cv on cv.owner_id=b.owner_id and cv.calculation_key='core_statistics' and cv.version='core-nlhe-1'
  left join public.metric_revision_runs run on (run.owner_id,run.revision_id,run.calculation_version_id)=(b.owner_id,r.id,cv.id) and run.status='ready'
  left join public.metric_evidence h on (h.owner_id,h.revision_id,h.seat_index,h.calculation_version_id)=(b.owner_id,r.id,r.hero_seat,run.calculation_version_id)
    and h.metric_key='hands' and h.opportunity_key='player-hand'
  group by b.id
), amounts as (
  select b.*,coalesce(h.recorded,0) recorded,coalesce(h.eligible,0) eligible,coalesce(h.coverage,'{}') coverage,
    case when b.j is not null then public.finance_minor(b.j->>'small',case when b.mode='cash' then b.scale else 0 end) else h.sm end sm,
    case when b.j is not null then public.finance_minor(b.j->>'big',case when b.mode='cash' then b.scale else 0 end) else h.bb end bb,
    public.finance_minor(b.j->>'initial',b.scale) + (select coalesce(sum(public.finance_minor(v,b.scale)),0)
      from jsonb_array_elements_text(coalesce(b.j->'additional','[]')) v) paid,
    public.finance_minor(b.j->>case when b.mode='cash' then 'cashOut' else 'payout' end,b.scale) got,
    case when b.mode='cash' then public.finance_minor(b.j->>'expenses',b.scale) end exp,
    case when b.mode='cash' then public.finance_minor(b.j->>'tips',b.scale) end tips,
    case when b.mode='cash' then public.finance_minor(b.j->>'rewards',b.scale) end rewards,
    case when b.mode='tournament' then public.finance_minor(b.j->>'fees',b.scale) end fees,
    case when b.mode='tournament' then public.finance_minor(b.j->>'bounties',b.scale) end bounties,
    case when b.mode='tournament' then public.finance_minor(b.j->>'refunds',b.scale) end refunds,
    case when b.started_at is not null and b.ended_at is not null and b.j->>'breakSeconds' ~ '^[0-9]{1,10}$'
      then greatest(0,floor(extract(epoch from b.ended_at-b.started_at))-(b.j->>'breakSeconds')::bigint)::bigint end sec
  from base b left join hand_count h on h.id=b.id
), normalized as (
  select a.*,case when a.ended_at is not null then a.got-a.paid end before,
    case when a.ended_at is not null then a.got-a.paid-coalesce(a.exp,0)-coalesce(a.tips,0)+coalesce(a.rewards,0)
      -coalesce(a.fees,0)+coalesce(a.bounties,0)+coalesce(a.refunds,0) end net,
    case when a.mode='tournament' then 'tourmoney:' else '' end||a.code||':'||a.scale unit,
    case when a.mode='tournament' then 'chips ' else '' end || a.sm||'/'||a.bb stake
  from amounts a
)
select n.id,coalesce(n.label,n.namespace),n.mode::text,n.origin,n.started_at,n.ended_at,
  (n.occurred at time zone coalesce(p_filters->>'zone','UTC'))::date::text,n.unit,n.stake,n.sec,
  n.paid,n.got,n.before,n.net,n.exp,n.tips,n.rewards,n.fees,n.bounties,n.refunds,n.recorded,n.eligible,n.coverage,n.j,
  case when n.ended_at is null then 'active' when n.net is null then 'incomplete' else 'complete' end
from normalized n where (nullif(p_filters->>'currency','') is null or n.code=p_filters->>'currency')
  and (nullif(p_filters->>'unit','') is null or n.unit=p_filters->>'unit')
  and (nullif(p_filters->>'small','') is null or n.sm::text=p_filters->>'small')
  and (nullif(p_filters->>'big','') is null or n.bb::text=p_filters->>'big')
  and (nullif(p_filters->>'status','') is null or p_filters->>'status'=case
    when n.ended_at is null then 'active' when n.net is null then 'incomplete' else 'complete' end)
  and (nullif(p_filters->>'outcome','') is null or
    case p_filters->>'outcome' when 'win' then n.net>0 when 'loss' then n.net<0 when 'even' then n.net=0 end)
$$;

-- Keep chart endpoints and both within-block extrema, with at most 160 selected points.
create function public.finance_curve(p_rows jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
with points as (
  select value row,ordinality i,(value->>'increment')::numeric amount from jsonb_array_elements(p_rows) with ordinality
), running as (
  select *,sum(amount) over(order by i) cumulative,count(*) over() n from points
), partitions as (
  select *, (i-1)*78/greatest(n,1) part from running
), ranked as (
  select *,row_number() over(partition by part order by cumulative,i) low,
    row_number() over(partition by part order by cumulative desc,i) high,
    lag(i,1,0) over(order by i) previous
  from partitions
), retained as (
  select *,lag(cumulative,1,0::numeric) over(order by i) prior,
    lag(i,1,0::bigint) over(order by i) prior_index
  from ranked where n<=160 or i in (1,n) or low=1 or high=1
)
select coalesce(jsonb_agg(row||jsonb_build_object('increment',amount::text,'cumulative',cumulative::text,
  'spanDelta',(cumulative-prior)::text,'spanCount',i-prior_index) order by i),'[]') from retained
$$;

create function public.finance_session_report(p_filters jsonb,p_group text,p_period text,p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$
with all_rows as materialized(select * from public.finance_sessions(p_filters-'unit')),
unit_list as (select distinct unit from all_rows where unit is not null order by unit),
picked as (select coalesce(nullif(p_filters->>'unit',''),(select unit from unit_list limit 1)) unit),
selected as materialized(select s.* from all_rows s where s.unit=(select unit from picked)),
ordered as (
  select *,sum(net) over(order by ended_at,id) running,row_number() over(order by ended_at,id) seq
  from selected where net is not null
), peaks as materialized (
  select *,greatest(0,max(running) over(order by seq)) peak,
    count(*) filter(where net>=0) over(order by seq) loss_group from ordered
), streaks as (select count(*) n from peaks where net<0 group by loss_group),
risk as (
  select greatest(0,max(running))::text high,
    (select (peak-running)::text from peaks order by seq desc limit 1) current_drawdown,
    max(peak-running)::text max_drawdown,min(net) filter(where net<0)::text largest_loss,
    (select max(n)::text from streaks) longest_losing,
    (select stddev_pop(total)::text from (select sum(net) total from selected where net is not null
      group by left(day,7) having left(day,7) is not null) m having count(*)>=3) monthly_variability
  from peaks having count(*)>0
), totals as (
  select count(*)::text sessions,count(*) filter(where ended_at is not null)::text completed,
    count(*) filter(where ended_at is null)::text active,count(*) filter(where net is not null)::text qualified,
    sum(net)::text net,sum(sec) filter(where ended_at is not null)::text sec,
    sum(net) filter(where net is not null and sec>0)::text timed_net,
    sum(sec) filter(where net is not null and sec>0)::text timed_sec,
    count(*) filter(where net>0)::text wins,max(net) filter(where net>0)::text largest_win,
    min(net) filter(where net<0)::text largest_loss,sum(expenses)::text expenses,sum(tips)::text tips,sum(rewards)::text rewards,
    sum(recorded)::text recorded,sum(eligible)::text eligible
  from selected
), calendar as (
  select day,count(*)::text sessions,sum(sec)::text sec,sum(net)::text net,count(net)::text qualified
  from selected where ended_at is not null and day is not null and left(day,7)=p_filters->>'calendar'
  group by day order by day
), report_groups as (
  select case p_group when 'venue' then label when 'stakes' then coalesce(stake,'Unknown')
    when 'weekday' then to_char(day::date,'Dy') when 'duration' then case
      when sec is null then 'Unknown' when sec<7200 then 'Under 2 hours' when sec<14400 then '2–4 hours' else '4+ hours' end
    when 'currency' then unit else left(day,7) end label,unit,
    count(*)::text sessions,count(net)::text qualified,
    sum(sec) filter(where ended_at is not null)::text sec,sum(net)::text net,
    sum(net) filter(where net is not null and sec>0)::text timed_net,sum(sec) filter(where net is not null and sec>0)::text timed_sec,
    count(*) filter(where net>0)::text wins,sum(expenses)::text expenses,sum(rewards)::text rewards,
    sum(recorded)::text recorded,sum(eligible)::text eligible
  from all_rows where ended_at is not null and unit is not null and (unit=(select unit from picked) or p_group='currency' and nullif(p_filters->>'unit','') is null) group by 1,2 order by 1 nulls last limit 120
), chart as (
  select case p_period when 'item' then day else date_trunc(
      case when p_period in ('week','month') then p_period else 'day' end,day::date::timestamp)::date::text end as "day",
    case when p_period='item' then id end ref, min(ended_at) occurred,sum(net) increment,count(*) count
  from selected where net is not null and day is not null group by 1,2
), history as (
  select s.*,row_number() over(order by case when p_filters->>'sort'='oldest' then started_at end asc nulls last,
    case when p_filters->>'sort'='net' then net end desc nulls last,
    case when p_filters->>'sort'='hours' then sec end desc nulls last,
    case when p_filters->>'sort'='hands' then recorded end desc nulls last,
    ended_at desc nulls first,started_at desc nulls last,id) ord
  from all_rows s where nullif(p_filters->>'unit','') is null or s.unit=p_filters->>'unit'
), paged as (
  select * from history order by ord offset greatest(0,least(p_offset,10000)) limit 25
)
select jsonb_build_object('unit',(select unit from picked),'units',coalesce((select jsonb_agg(unit) from unit_list),'[]'),
 'venues',coalesce((select jsonb_agg(label order by label) from (select distinct label from all_rows limit 100) v),'[]'),
 'totals',(select to_jsonb(totals) from totals),'status',jsonb_build_object('sessions',(select count(*) from history),
   'active',(select count(*) from history where ended_at is null),'completed',(select count(*) from history where ended_at is not null)),
 'risk',(select to_jsonb(risk) from risk),'calendar',coalesce((select jsonb_agg(to_jsonb(calendar)) from calendar),'[]'),
 'groups',coalesce((select jsonb_agg(to_jsonb(report_groups)) from report_groups),'[]'),
 'series',public.finance_curve(coalesce((select jsonb_agg(to_jsonb(chart) order by occurred,ref) from chart),'[]')),
 'history',coalesce((select jsonb_agg(to_jsonb(paged)-array['ord','settings']||jsonb_build_object(
   'invested',invested::text,'returned',returned::text,'before',before::text,'net',net::text,
   'expenses',expenses::text,'tips',tips::text,'rewards',rewards::text,'fees',fees::text,
   'bounties',bounties::text,'refunds',refunds::text,'notes',settings->>'notes') order by ord) from paged),'[]'))
$$;

create function public.finance_hand_report(p_filters jsonb,p_group text,p_period text,p_measure text)
returns jsonb language sql stable security invoker set search_path='' as $$
with scope as (
  select public.finance_bounds(case when p_filters->>'source'='online' then p_filters||'{"source":"import"}'
    when nullif(p_filters->>'source','') is null then p_filters-'source' else p_filters end) f,
    coalesce(p_filters->>'zone','UTC') zone
), base as materialized (
  select p.*, (p.occurred_at at time zone s.zone)::date as "day",r.namespace,r.capacity,r.small_blind,
    coalesce(hs.label,src.observed_metadata->>'table') venue,mem.session_id,
    coalesce(ctx.evidence_context->>'tableSize','unknown') table_size,
    coalesce(ctx.evidence_context->>'depth','unknown') depth,coalesce(ctx.evidence_context->>'pot','unknown') pot,
    case src.observed_metadata->>'gameFormat' when 'fast-fold' then 'Fast-fold' when 'regular' then 'Regular' else 'Unknown' end format
  from scope s cross join lateral public.study_population(s.f,array['hero']) p
  join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
  left join public.source_records src on (src.owner_id,src.id)=(r.owner_id,r.source_record_id)
  left join lateral(select m.session_id from public.session_hand_memberships m where (m.owner_id,m.hand_id)=(p.owner_id,p.hand_id)
    order by m.manual_override desc,m.id limit 1) mem on true
  left join public.sessions hs on (hs.owner_id,hs.id)=(p.owner_id,mem.session_id)
  left join public.metric_evidence ctx on (ctx.owner_id,ctx.revision_id,ctx.seat_index,ctx.calculation_version_id)
    =(p.owner_id,p.revision_id,p.seat_index,p.advanced_id)
    and ctx.metric_key='advanced_context' and ctx.opportunity_key='player-hand' and p.advanced_state='ready'
  where nullif(p_filters->>'venue','') is null or p_filters->>'venue'=coalesce(hs.label,src.observed_metadata->>'table',r.namespace)
), unit_list as(select distinct unit from base where unit is not null order by unit),
picked as(select coalesce(nullif(p_filters->>'unit',''),(select unit from unit_list limit 1)) unit),
selected as materialized(
  select b.*,n.net,n.reported,n.bb,n.played,n.vpip_n,n.vpip_d,n.pfr_n,n.pfr_d,n.raise_n,n.raise_d,
    case when showdown.numerator=1 then 'showdown' when showdown.numerator=0 then 'non-showdown' else 'unclassified' end classification
  from base b
  left join lateral (
    select max(numerator) filter(where metric_key='net' and ok) net,
      max(numerator) filter(where metric_key='reported_net' and ok) reported,
      max(numerator) filter(where metric_key='bb100' and ok) bb,
      max(numerator) filter(where metric_key='hands' and ok) played,
      max(numerator) filter(where metric_key='vpip' and ok) vpip_n,max(denominator) filter(where metric_key='vpip' and ok) vpip_d,
      max(numerator) filter(where metric_key='pfr' and ok) pfr_n,max(denominator) filter(where metric_key='pfr' and ok) pfr_d,
      max(numerator) filter(where metric_key='three_bet' and ok) raise_n,max(denominator) filter(where metric_key='three_bet' and ok) raise_d
    from (select e.*,eligibility='eligible' and exclusion_reason is null ok
      from public.metric_evidence e
      where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(b.owner_id,b.revision_id,b.seat_index,b.core_id)
       and b.core_state='ready' and e.metric_key in ('net','reported_net','bb100','hands','vpip','pfr','three_bet')) e
  ) n on true
  left join public.metric_evidence showdown on (showdown.owner_id,showdown.revision_id,showdown.seat_index,showdown.calculation_version_id)
    =(b.owner_id,b.revision_id,b.seat_index,b.advanced_id) and showdown.metric_key='showdowns'
    and showdown.eligibility='eligible' and showdown.exclusion_reason is null and b.advanced_state='ready'
  where b.unit=(select unit from picked)
), sampled as materialized(
  select * from selected where p_filters->>'sample'='descriptive' or coverage in ('complete_import','partial_import')
), totals as (
  select (select count(*) from selected)::text recorded,(select count(reported) from selected)::text reported_count,
    (select sum(reported) from selected)::text reported_net,count(played)::text eligible,count(net)::text reconciled,
    count(*)::text sample_count,sum(net)::text net,count(bb)::text bb_count,
    sum(net) filter(where classification='showdown')::text showdown,
    sum(net) filter(where classification='non-showdown')::text non_showdown,
    sum(net) filter(where classification='unclassified')::text unclassified,
    count(net) filter(where classification='showdown')::text showdown_count,
    count(net) filter(where classification='non-showdown')::text non_showdown_count,
    count(net) filter(where classification='unclassified')::text unclassified_count,
    sum(vpip_n)::text vpip_n,sum(vpip_d)::text vpip_d,sum(pfr_n)::text pfr_n,sum(pfr_d)::text pfr_d,
    sum(raise_n)::text raise_n,sum(raise_d)::text raise_d
  from sampled
), bb_stakes as (
  select big_blind::text blind,sum(bb)::text net from sampled where bb is not null and big_blind>0 group by big_blind
), chart as (
  select coalesce(case p_period when 'item' then day::text else date_trunc(case when p_period in ('week','month') then p_period else 'day' end,day::timestamp)::date::text end,'Undated') as "day",
    case when p_period='item' then hand_id end ref,min(s.occurred_at) occurred,
    sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) increment,
    count(*) count
  from sampled s where (case when p_measure='bb' then bb is not null and big_blind>0 else net is not null end)
  group by 1,2
), group_rows as materialized (
  select case p_group when 'stakes' then coalesce(small_blind::text||'/'||big_blind::text,'Unknown')
    when 'day' then day::text when 'format' then format when 'table' then table_size
    when 'session' then coalesce(session_id::text,'Unassigned') when 'depth' then depth when 'pot' then pot else namespace end label,
    min(venue) example_venue,
    count(*)::text recorded,count(net)::text qualified,sum(net)::text net,
    sum(net) filter(where classification='showdown')::text showdown,
    sum(net) filter(where classification='non-showdown')::text non_showdown,
    sum(net) filter(where classification='unclassified')::text unclassified,
    sum(vpip_n)::text vpip_n,sum(vpip_d)::text vpip_d,sum(pfr_n)::text pfr_n,sum(pfr_d)::text pfr_d,
    sum(raise_n)::text raise_n,sum(raise_d)::text raise_d,
    count(bb)::text bb_count,array_agg(distinct coverage) coverage
  from sampled group by 1 order by 1 nulls last limit 120
), labeled as (
 select s.*, case p_group when 'stakes' then coalesce(small_blind::text||'/'||big_blind::text,'Unknown')
    when 'day' then day::text when 'format' then format when 'table' then table_size
    when 'session' then coalesce(session_id::text,'Unassigned') when 'depth' then depth when 'pot' then pot else namespace end label
 from sampled s where bb is not null and big_blind>0
), group_bb as (
  select l.label,big_blind::text blind,sum(bb)::text net from labeled l join group_rows r using(label) group by 1,2
), group_bb_json as (
 select label,jsonb_agg(to_jsonb(group_bb)-'label') values from group_bb group by label
), coverage as (
 select coverage,count(*)::text count from selected group by 1
), progress as (
 select count(*) filter(where core_state='pending')::text pending,count(*) filter(where core_state='failed')::text failed,
    count(*) filter(where advanced_state='pending')::text class_pending,count(*) filter(where advanced_state='failed')::text class_failed
 from selected
)
select jsonb_build_object('unit',(select unit from picked),'units',coalesce((select jsonb_agg(unit) from unit_list),'[]'),
 'venues',coalesce((select jsonb_agg(venue order by venue) from (select distinct coalesce(venue,namespace) venue from base limit 100) v),'[]'),
 'totals',(select to_jsonb(totals) from totals),'progress',(select to_jsonb(progress) from progress),
 'coverage',coalesce((select jsonb_agg(to_jsonb(coverage)) from coverage),'[]'),
 'bbStakes',coalesce((select jsonb_agg(to_jsonb(bb_stakes)) from bb_stakes),'[]'),
 'groups',coalesce((select jsonb_agg(to_jsonb(g)||jsonb_build_object('bbStakes',coalesce(b.values,'[]')) order by g.label)
   from group_rows g left join group_bb_json b using(label)),'[]'),
 'series',public.finance_curve(coalesce((select jsonb_agg(to_jsonb(chart) order by occurred,ref) from chart),'[]')))
$$;

create function public.finance_session_detail(p_id uuid,p_zone text,p_offset integer)
returns jsonb language sql stable security invoker set search_path='' as $$
with session as materialized(select * from public.finance_sessions(jsonb_build_object('session',p_id::text,'zone',p_zone))),
review as (
 select h.id,h.revision_id,h.native_hand_id,h.occurred_at,h.note,h.tags,h.net,h.net_kind,
   coalesce(h.coverage,case when h.origin='import' and h.status='complete' then 'complete_import'
     when h.origin='import' then 'partial_import' when h.status='complete' then 'complete_manual' else 'partial_manual' end) coverage,
   pots.largest,max(h.net_order) over() largest_win,min(h.net_order) over() largest_loss,max(pots.largest) over() largest_pot
 from session s join public.hand_library h on h.session_id=s.id and h.owner_id=(select auth.uid())
 left join lateral(select max(gross) largest from public.pots where (owner_id,revision_id)=(h.owner_id,h.revision_id)) pots on true
), page as (
 select * from review order by occurred_at desc nulls last,id offset greatest(0,least(p_offset,10000)) limit 25
)
select case when exists(select 1 from session) then jsonb_build_object(
 'session',(select to_jsonb(s)||jsonb_build_object('invested',invested::text,'returned',returned::text,'before',before::text,
  'net',net::text,'expenses',expenses::text,'tips',tips::text,'rewards',rewards::text,'fees',fees::text,
  'bounties',bounties::text,'refunds',refunds::text) from session s),
 'hands',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('largest',largest::text)
   order by occurred_at desc nulls last,id) from page p),'[]'),
 'summary',(select jsonb_build_object('wins',count(*) filter(where net::numeric>0),'losses',count(*) filter(where net::numeric<0),
    'largestWin',max(largest_win) filter(where largest_win>0)::text,'largestLoss',min(largest_loss) filter(where largest_loss<0)::text,
    'largestPot',max(largest_pot)::text) from review)
) end
$$;

revoke all on function public.finance_minor(text,integer),public.finance_bounds(jsonb),public.finance_sessions(jsonb),
  public.finance_curve(jsonb),public.finance_session_report(jsonb,text,text,integer),
  public.finance_hand_report(jsonb,text,text,text),public.finance_session_detail(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.finance_minor(text,integer),public.finance_bounds(jsonb),public.finance_sessions(jsonb),
  public.finance_curve(jsonb),public.finance_session_report(jsonb,text,text,integer),
  public.finance_hand_report(jsonb,text,text,text),public.finance_session_detail(uuid,text,integer) to authenticated;

create function public.finance_hand_rows(p_filters jsonb,p_offset integer,p_limit integer)
returns table(id uuid,revision_id uuid,native_id text,occurred_at timestamptz,unit text,
  net text,reported text,coverage text,state text,source text)
language sql stable security invoker set search_path='' as $$
with scope as (select public.finance_bounds(case when p_filters->>'source'='online' then p_filters||'{"source":"import"}'
  when nullif(p_filters->>'source','') is null then p_filters-'source' else p_filters end) f)
select p.hand_id,p.revision_id,h.native_hand_id,p.occurred_at,p.unit,e.net::text,e.reported::text,p.coverage,p.core_state,p.source_kind
from scope s cross join lateral public.study_population(s.f,array['hero']) p
join public.hands h on (h.owner_id,h.id)=(p.owner_id,p.hand_id)
join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
left join public.source_records src on (src.owner_id,src.id)=(r.owner_id,r.source_record_id)
left join lateral(select m.session_id from public.session_hand_memberships m where (m.owner_id,m.hand_id)=(p.owner_id,p.hand_id)
  order by m.manual_override desc,m.id limit 1) mem on true
left join public.sessions hs on (hs.owner_id,hs.id)=(p.owner_id,mem.session_id)
left join lateral (
  select max(numerator) filter(where metric_key='net') net,
    max(numerator) filter(where metric_key='reported_net') reported,
    max(numerator) filter(where metric_key='bb100') bb
  from public.metric_evidence where (owner_id,revision_id,seat_index,calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.core_id)
    and metric_key in ('net','reported_net','bb100') and eligibility='eligible' and exclusion_reason is null and p.core_state='ready'
) e on true
where (p_filters->>'sample'='descriptive' or p.coverage in ('complete_import','partial_import'))
  and (nullif(p_filters->>'unit','') is null or p.unit=p_filters->>'unit')
  and (p_filters->>'undated' is distinct from 'true' or p.occurred_at is null)
  and (nullif(p_filters->>'venue','') is null or p_filters->>'venue'=coalesce(hs.label,src.observed_metadata->>'table',r.namespace))
  and (p_filters->>'reconciled' is distinct from 'true' or case when p_filters->>'measurement'='bb' then e.bb is not null else e.net is not null end)
order by p.occurred_at desc nulls last,p.hand_id
offset greatest(0,least(p_offset,10000)) limit greatest(1,least(p_limit,10001))
$$;

create function public.finance_session_export(p_filters jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(to_jsonb(s)-array['settings']||jsonb_build_object(
  'invested',s.invested::text,'returned',s.returned::text,'before',s.before::text,'net',s.net::text,
  'expenses',s.expenses::text,'tips',s.tips::text,'rewards',s.rewards::text,'fees',s.fees::text,
  'bounties',s.bounties::text,'refunds',s.refunds::text,'notes',s.settings->>'notes')),'[]')
from (select * from public.finance_sessions(p_filters) order by ended_at desc nulls first,id limit 10001) s
$$;
revoke all on function public.finance_hand_rows(jsonb,integer,integer),public.finance_session_export(jsonb) from public,anon,authenticated;
grant execute on function public.finance_hand_rows(jsonb,integer,integer),public.finance_session_export(jsonb) to authenticated;
