-- A session suggestion is a known chronological cluster within one import.
-- Do not estimate duration, cash flows, or dates for undated hands.
create function public.group_imported_hands(p_batch uuid)
returns setof uuid language plpgsql security invoker set search_path='' as $$
declare who uuid := auth.uid();
begin
  if not exists(select 1 from public.import_batches where owner_id=who and id=p_batch
    and namespace='hand-history' and status in ('complete','complete_with_issues','failed'))
    then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text||'/import-groups',0));
  return query
  with ordered as (
    select a.*, s.player_id hero, info.table_name,
      lag(a.occurred_at) over(partition by a.namespace,a.mode,s.player_id,a.currency,a.minor_scale,
        a.tournament_id,a.small_blind,a.big_blind,info.table_name order by a.occurred_at,a.hand_id) previous_at
    from public.import_active_hands(p_batch) a
    join public.hand_seats s on (s.owner_id,s.revision_id,s.seat_index)=(a.owner_id,a.revision_id,a.hero_seat)
    cross join lateral (select nullif(a.observed_metadata->>'table','') table_name) info
    where a.occurred_at is not null and a.session_id is null and s.player_id is not null
      and (info.table_name is not null or a.tournament_id is not null)
  ), clustered as (
    select *,sum(case when previous_at is null or occurred_at-previous_at>interval '60 minutes' then 1 else 0 end)
      over(partition by namespace,mode,hero,currency,minor_scale,tournament_id,small_blind,big_blind,table_name
        order by occurred_at,hand_id) cluster
    from ordered
  ), members as materialized (
    select *,md5(who::text||'/import-session/1/'||first_value(hand_id) over(
      partition by namespace,mode,hero,currency,minor_scale,tournament_id,small_blind,big_blind,table_name,cluster
      order by occurred_at,hand_id)::text)::uuid group_id
    from clustered
  ), groups as (
    insert into public.sessions(id,namespace,mode,hero_player_id,label,started_at,ended_at,timezone,currency,
      minor_scale,tournament_id,grouping_version)
    select group_id,namespace,mode,hero,'Imported · '||left(coalesce(table_name,'Tournament'),80),
      min(occurred_at),max(occurred_at),'UTC',currency,minor_scale,tournament_id,'import-time-gap-1'
    from members group by group_id,namespace,mode,hero,table_name,currency,minor_scale,tournament_id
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
