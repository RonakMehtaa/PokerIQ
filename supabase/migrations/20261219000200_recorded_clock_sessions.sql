-- Group complete imports using verified instants or a separate source-clock stream.
create or replace function public.group_imported_hands(p_batch uuid default null)
returns setof uuid language plpgsql security invoker set search_path='' as $$
declare who uuid := auth.uid();
begin
  if who is null or (p_batch is not null and not exists(select 1 from public.import_batches where owner_id=who and id=p_batch
    and namespace='hand-history' and status in ('complete','complete_with_issues','failed')))
    then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text||'/import-groups',0));
  return query
  with candidates as (
    select a.* from public.import_active_hands(p_batch) a where p_batch is not null
    union all
    select a.* from public.statistics_active_hands a
    where p_batch is null and a.owner_id=who and a.source_kind='import'
      and not exists (
        select 1 from public.source_records sr
        join public.import_file_records fr on (fr.owner_id,fr.source_record_id)=(sr.owner_id,sr.id)
        join public.import_batch_files f on (f.owner_id,f.id)=(fr.owner_id,fr.file_id)
        join public.import_batches b on (b.owner_id,b.id)=(f.owner_id,f.batch_id)
        where (sr.owner_id,sr.id)=(a.owner_id,a.source_record_id)
          and b.status not in ('complete','complete_with_issues','failed')
      )
  ), ordered as (
    select a.*,s.player_id hero,info.table_name,info.clock_at,(a.occurred_at is null) source_clock,
      lag(info.clock_at) over(partition by a.namespace,a.mode,s.player_id,a.currency,a.minor_scale,
        a.tournament_id,a.small_blind,a.big_blind,info.table_name,(a.occurred_at is null) order by info.clock_at,a.hand_id) previous_at
    from candidates a
    join public.hand_seats s on (s.owner_id,s.revision_id,s.seat_index)=(a.owner_id,a.revision_id,a.hero_seat)
    cross join lateral (select nullif(a.observed_metadata->>'table','') table_name,
      coalesce(a.occurred_at at time zone 'UTC',public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp')) clock_at) info
    where info.clock_at is not null and a.session_id is null and a.coverage='complete_import' and s.player_id is not null
      and (info.table_name is not null or a.tournament_id is not null)
  ), clustered as (
    select *,sum(case when previous_at is null or clock_at-previous_at>interval '60 minutes' then 1 else 0 end)
      over(partition by namespace,mode,hero,currency,minor_scale,tournament_id,small_blind,big_blind,table_name,source_clock
        order by clock_at,hand_id) cluster
    from ordered
  ), members as materialized (
    select *,md5(who::text||'/import-session/1/'||first_value(hand_id) over(
      partition by namespace,mode,hero,currency,minor_scale,tournament_id,small_blind,big_blind,table_name,source_clock,cluster
      order by clock_at,hand_id)::text)::uuid group_id
    from clustered
  ), groups as (
    insert into public.sessions(id,namespace,mode,hero_player_id,label,started_at,ended_at,timezone,currency,
      minor_scale,tournament_id,grouping_version)
    select group_id,namespace,mode,hero,'Imported · '||left(coalesce(table_name,'Tournament'),80),
      min(occurred_at),max(occurred_at),case when not source_clock then 'UTC' end,
      currency,minor_scale,tournament_id,case when source_clock then 'import-source-clock-gap-1' else 'import-time-gap-1' end
    from members group by group_id,namespace,mode,hero,table_name,currency,minor_scale,tournament_id,source_clock
    on conflict(id) do nothing
    returning id
  ), memberships as (
    insert into public.session_hand_memberships(session_id,hand_id,hero_player_id,namespace,mode)
    select m.group_id,m.hand_id,m.hero,m.namespace,m.mode from members m
    where exists(select 1 from groups g where g.id=m.group_id)
       or exists(select 1 from public.sessions g where (g.owner_id,g.id)=(who,m.group_id))
    on conflict(owner_id,hero_player_id,hand_id) do nothing
    returning session_id
  ) select distinct session_id from memberships;
end;
$$;
revoke all on function public.group_imported_hands(uuid) from public,anon;
grant execute on function public.group_imported_hands(uuid) to authenticated;

-- Source-clock bounds are derived from current membership and travel with
-- archived hands. The nullable verified timestamps on sessions stay intact.
create view public.poker_analytical_session_dates with (security_invoker=true) as
select s.id,s.label,s.namespace,s.started_at,s.ended_at,
  clocks.first_recorded,clocks.last_recorded,
  coalesce(s.started_at at time zone 'UTC',clocks.first_recorded) sort_start
from public.sessions s
left join lateral (
  select min(c.moment) first_recorded,max(c.moment) last_recorded
  from public.session_hand_memberships m
  join public.hands h on (h.owner_id,h.id)=(m.owner_id,m.hand_id)
  join public.hand_revisions r on (r.owner_id,r.id)=(h.owner_id,h.active_revision_id)
  join public.source_records src on (src.owner_id,src.id)=(r.owner_id,r.source_record_id)
  cross join lateral (select public.poker_recorded_clock(src.observed_metadata->>'sourceTimestamp') moment) c
  where s.grouping_version='import-source-clock-gap-1' and (m.owner_id,m.session_id)=(s.owner_id,s.id)
) clocks on true
where s.owner_id=(select auth.uid());
revoke all on public.poker_analytical_session_dates from public,anon,authenticated;
grant select on public.poker_analytical_session_dates to authenticated;

create or replace function public.poker_latest_analytical_session()
returns uuid language sql stable security invoker set search_path='' as $$
select s.id from public.poker_analytical_session_dates s
where s.ended_at is not null or s.last_recorded is not null
order by coalesce(s.ended_at at time zone 'UTC',s.last_recorded)::date desc,
  (s.ended_at is not null) desc,coalesce(s.ended_at at time zone 'UTC',s.last_recorded) desc,
  coalesce(s.started_at at time zone 'UTC',s.first_recorded) desc nulls last,s.id desc limit 1
$$;

create or replace function public.poker_analytical_sessions(p_filters jsonb,p_sort text,p_offset int)
returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with population as materialized (
 select p.*,r.occurred_at,m.session_id,r.small_blind,
   case when r.occurred_at is null then public.poker_recorded_clock(src.observed_metadata->>'sourceTimestamp') end recorded
 from public.statistics_population('core-nlhe-1',p_filters) p
 join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
 left join public.source_records src on (src.owner_id,src.id)=(r.owner_id,r.source_record_id)
 join lateral (
   select x.session_id from public.session_hand_memberships x
   where (x.owner_id,x.hand_id)=(p.owner_id,p.hand_id)
   order by x.manual_override desc,x.id limit 1
 ) m on true
), summary as materialized (
 select p.session_id,count(*) hands,count(e.net) reconciled,min(p.occurred_at) first_hand,min(p.recorded) first_recorded,
   count(*) filter(where p.state='pending') pending,count(*) filter(where p.state='failed') failed,
   case when count(p.small_blind)=count(*) and count(p.big_blind)=count(*) and min(p.small_blind)=max(p.small_blind) and min(p.big_blind)=max(p.big_blind)
     then min(p.small_blind)||'/'||min(p.big_blind) end stake,
   sum(e.vpip_n) vpip_n,sum(e.vpip_d) vpip_d,
   sum(e.net)::text net,sum(e.net/nullif(p.big_blind,0))::text net_bb,
   (100*sum(e.net/nullif(p.big_blind,0))/nullif(count(e.net) filter(where p.big_blind>0),0))::text bb100
 from population p
 left join lateral (
    select max(e.numerator) filter(where e.metric_key='net') net,
      sum(e.numerator) filter(where e.metric_key='vpip' and ('descriptive'=p_filters->>'sample' or e.coverage='complete_import')) vpip_n,
      sum(e.denominator) filter(where e.metric_key='vpip' and ('descriptive'=p_filters->>'sample' or e.coverage='complete_import')) vpip_d
    from public.metric_evidence e
    where p.state='ready' and e.metric_key in ('net','vpip')
    and e.eligibility='eligible' and e.exclusion_reason is null
    and (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.version_id)
    offset 0
 ) e on true
 group by p.session_id
), items as (
 select s.id,s.label,s.mode,s.namespace,s.started_at,s.ended_at,x.*,
   case when s.mode='cash' then s.currency||':'||s.minor_scale else 'chips:'||s.tournament_id end unit,
   case when s.namespace='live-logger' and s.ended_at>s.started_at then floor(extract(epoch from s.ended_at-s.started_at))::bigint end seconds
 from summary x join public.sessions s on s.id=x.session_id and s.owner_id=(select auth.uid())
), trend as (
 select id,label,unit,coalesce(coalesce(started_at,first_hand) at time zone 'UTC',first_recorded) moment,
   coalesce(started_at,first_hand) is null source_clock,hands,reconciled,
   net,
   (case when net is not null then sum(net::numeric) over w end)::text cumulative,
   vpip_n::text,vpip_d::text,
   case when vpip_d>0 then (100*sum(vpip_n) over recent_window/nullif(sum(vpip_d) over recent_window,0))::text end rolling_vpip
 from items where (coalesce(started_at,first_hand) is not null or first_recorded is not null) and unit is not null
 window w as (partition by unit,(coalesce(started_at,first_hand) is null) order by coalesce(coalesce(started_at,first_hand) at time zone 'UTC',first_recorded),id),
        recent_window as (partition by unit,(coalesce(started_at,first_hand) is null) order by coalesce(coalesce(started_at,first_hand) at time zone 'UTC',first_recorded),id rows between 4 preceding and current row)
 order by moment desc,id desc limit 120
), page as (
 select *,row_number() over(order by
    case when p_sort='net' then unit end,
    case when p_sort='net' then net::numeric end desc nulls last,
    case when p_sort='hands' then hands end desc nulls last,
    case when p_sort='hours' then seconds end desc nulls last,
    case when p_sort='oldest' then coalesce(coalesce(started_at,first_hand) at time zone 'UTC',first_recorded) end asc nulls last,
    coalesce(coalesce(started_at,first_hand) at time zone 'UTC',first_recorded) desc nulls last,id) ordinal
 from items
 order by ordinal offset greatest(0,least(p_offset,10000)) limit 25
)
select jsonb_build_object(
 'count',(select count(*) from items),
 'observed',coalesce((select sum(hands) from items),0),
 'trend',coalesce((select jsonb_agg(to_jsonb(trend) order by moment,id) from trend),'[]'),
 'rows',coalesce((select jsonb_agg(to_jsonb(page) order by ordinal) from page),'[]'))
$$;
revoke all on function public.poker_analytical_sessions(jsonb,text,int) from public,anon;
grant execute on function public.poker_analytical_sessions(jsonb,text,int) to authenticated;
