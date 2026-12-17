-- Read only the current evidence needed by Overview. All monetary aggregates
-- remain decimal strings and all joins stay under the caller's RLS policies.
create or replace function public.poker_workspace_overview(p_filters jsonb,p_measure text)
returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with available as materialized (
 select p.*,m.session_id,coalesce(p.position,'unknown') pos
 from public.study_population(p_filters-'scopeUnit',array[coalesce(p_filters->>'player','hero')]) p
 left join lateral (
   select session_id from public.session_hand_memberships m
   where (m.owner_id,m.hand_id)=(p.owner_id,p.hand_id) order by manual_override desc,id limit 1
 ) m on true
), preferred as (
 select coalesce(p_filters->>'overviewDefault'='true',false) and exists(
   select from available where mode='cash' and source_kind='import'
 ) as imported_cash
), base as materialized (
 select a.* from available a where (select imported_cash from preferred) is not true
   or (a.mode='cash' and a.source_kind='import')
), units as (
 select unit,count(*) hands from base where unit is not null group by unit order by count(*) desc,unit limit 40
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
  select max(n) filter(where metric='net' and exclusion_reason is null) net,
    bool_or(metric='net' and exclusion_reason='unreconciled_settlement') unreconciled,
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
  ) e where (e.eligibility='eligible' and e.exclusion_reason is null and
    (p_filters->>'sample'='descriptive' or e.coverage in ('complete_import','partial_import') or e.metric in ('net','bb100','showdowns')))
    or (e.metric='net' and e.exclusion_reason='unreconciled_settlement')
 ) m on true
 left join public.all_in_awards a on (a.owner_id,a.revision_id,a.seat,a.engine,a.definition)=
   (p.owner_id,p.revision_id,p.seat_index,'nlhe-equity-1','all-in-nlhe-1') and a.net=m.net and p.unit=(select unit from selected_unit)
), selected as materialized (
 select * from evidence where unit=(select unit from selected_unit)
), breakdown as (
 select pos,
   count(*)::int hands,
   sum(net)::text net,count(net)::int reconciled,
   count(bb) filter(where big_blind>0)::int bb_count,
   sum(vpip_n)::text vpip_n,sum(vpip_d)::text vpip_d,
   sum(pfr_n)::text pfr_n,sum(pfr_d)::text pfr_d,
   sum(three_bet_n)::text three_bet_n,sum(three_bet_d)::text three_bet_d
 from selected group by pos
), stakes as (
 select pos,big_blind::text blind,sum(bb)::text net from selected where bb is not null and big_blind>0
 group by grouping sets ((pos,big_blind),(big_blind))
), eligible_chart_hands as materialized (
 select * from selected where net is not null
   and (p_measure is distinct from 'bb' or (bb is not null and big_blind>0))
), verified_links as materialized (
 select f.id file_id,f.batch_id,sr.hand_id,min(fr.record_index)+1 ordinal
 from public.import_batch_files f
 join public.import_file_records fr on (fr.owner_id,fr.file_id)=(f.owner_id,f.id)
 join public.source_records sr on (sr.owner_id,sr.id)=(fr.owner_id,fr.source_record_id)
 join population p on (p.owner_id,p.hand_id)=(sr.owner_id,sr.hand_id)
 where f.owner_id=(select auth.uid())
   and (p_filters->>'batch' is null or f.batch_id::text=p_filters->>'batch')
   and f.status='complete' and f.artifact_id=sr.artifact_id
   and fr.status in ('accepted','partial','duplicate','rejected')
   and (exists(select from eligible_chart_hands where occurred_at is null)
     or (p_filters->>'batch' is null and not exists(select from selected where net is not null)))
 group by f.id,f.batch_id,sr.hand_id
), ordered_file as (
 select case when count(*)=1 then (array_agg(file_id))[1] end id
 from (
   select file_id from verified_links l join eligible_chart_hands e using(hand_id)
   group by file_id having count(*)=(select count(*) from eligible_chart_hands)
 ) candidates
), source_order as (
 select l.hand_id,l.ordinal from verified_links l where l.file_id=(select id from ordered_file)
), series as (
 select case when source_order.ordinal is null then e.occurred_at end moment,
   source_order.ordinal,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) actual,
   sum(case when p_measure='bb' then delta_micro/(1000000*nullif(big_blind,0)::numeric) else delta_micro/1000000 end) adjustment,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='showdown') showdown,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='nonshowdown') nonshowdown,
   sum(case when p_measure='bb' then bb::numeric/nullif(big_blind,0) else net end) filter(where kind='unclassified') unclassified,
   count(*)::int hands,count(delta_micro)::int adjusted_hands,
   bool_or(kind='showdown') has_showdown,
   bool_or(kind='nonshowdown') has_nonshowdown,
   bool_or(kind='unclassified') has_unclassified
 from eligible_chart_hands e left join source_order using(hand_id)
 where e.occurred_at is not null or source_order.ordinal is not null
 group by 1,2
), point_rows as (
 select *,row_number() over(order by moment,ordinal) ord,count(*) over() total,
  sum(hands) over w hand_count,
  sum(actual) over w running, sum(actual+coalesce(adjustment,0)) over w adjusted,
  sum(coalesce(showdown,0)) over w sd, sum(coalesce(nonshowdown,0)) over w nsd,
  sum(coalesce(unclassified,0)) over w uc
 from series window w as (order by moment,ordinal)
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
 select count(*)::int observed,count(net)::int reconciled,
  count(*) filter(where unreconciled and net is null)::int unreconciled,
  count(*) filter(where core_state='pending')::int core_pending,
  count(*) filter(where core_state='failed')::int core_failed,
  count(bb) filter(where big_blind>0)::int bb_count,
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
 'default_cash',(select imported_cash from preferred),
 'recovery_batch',coalesce(p_filters->>'batch',(
   select batch_id::text from verified_links group by batch_id
   order by count(distinct hand_id) desc,batch_id limit 1)),
 'source_ordered',exists(select from series where ordinal is not null),
 'plotted',coalesce((select sum(hands) from series),0),
 'plotted_adjusted',coalesce((select sum(adjusted_hands) from series),0),
 'plotted_showdown',exists(select from series where has_showdown),
 'plotted_nonshowdown',exists(select from series where has_nonshowdown),
 'plotted_unclassified',exists(select from series where has_unclassified),
 'series',coalesce((select jsonb_agg(jsonb_build_object(
    'label',coalesce(to_char(moment at time zone 'UTC','YYYY-MM-DD HH24:MI:SS')||' UTC','Source record '||ordinal),
    'hands',hand_count,'actual',running::text,'adjusted',adjusted::text,
    'showdown',sd::text,'nonshowdown',nsd::text,'unclassified',uc::text) order by ord)
   from point_rows where ord=1 or ord=total or (ord-1)%greatest(1,ceil(total/160.0)::int)=0),'[]'),
 'issues',coalesce((select sum(f.rejected+f.unsupported) from public.hand_import_file_summary f
   where f.owner_id=(select auth.uid()) and f.batch_id::text=p_filters->>'batch'),0)
)
$$;
