alter table public.user_notes add column tags text[] not null default '{}';
alter table public.user_notes drop constraint user_notes_body_check;
alter table public.user_notes add constraint user_notes_body_check check (
  length(body)<=4000 and cardinality(tags)<=16 and (hand_id is not null or length(btrim(body))>0)
);
grant insert(tags),update(tags) on public.user_notes to authenticated;
create unique index hand_library_one_note on public.user_notes(owner_id,hand_id) where hand_id is not null and player_id is null;
create index live_observations_by_hand on public.live_hand_observations(owner_id,hand_id,created_at desc);
create index source_conflicts_by_hand on public.source_records(owner_id,hand_id) where status='conflict';

create table public.hand_conflict_resolutions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  source_record_id uuid not null,
  hand_id uuid not null,
  revision_id uuid not null,
  decision text not null check(decision in ('keep','accept')),
  decided_at timestamptz not null default now(),
  unique(owner_id,source_record_id),
  foreign key(owner_id,source_record_id) references public.source_records(owner_id,id) on delete cascade,
  foreign key(owner_id,hand_id) references public.hands(owner_id,id) on delete cascade,
  foreign key(owner_id,revision_id) references public.hand_revisions(owner_id,id) on delete cascade
);
alter table public.hand_conflict_resolutions enable row level security;
revoke all on public.hand_conflict_resolutions from public,anon,authenticated;
grant select on public.hand_conflict_resolutions to authenticated;
grant insert(source_record_id,hand_id,revision_id,decision) on public.hand_conflict_resolutions to authenticated;
create policy owner_conflict_resolution on public.hand_conflict_resolutions to authenticated
  using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));

-- Session namespace identifies the session's hero mapping. The hand can
-- originate elsewhere, provided the actor and units are explicitly compatible.
do $$
declare f text;
begin
  select conname into strict f from pg_constraint
    where conrelid='public.session_hand_memberships'::regclass and confrelid='public.hands'::regclass;
  execute format('alter table public.session_hand_memberships drop constraint %I',f);
end;
$$;
alter table public.session_hand_memberships add foreign key(owner_id,hand_id)
  references public.hands(owner_id,id) on delete cascade;
create function poker_private.check_library_membership()
returns trigger language plpgsql security invoker set search_path='' as $$
declare session public.sessions; revision public.hand_revisions; hero uuid;
begin
  select * into session from public.sessions where owner_id=new.owner_id and id=new.session_id;
  if not found then raise foreign_key_violation; end if;
  select r.* into revision from public.hands h join public.hand_revisions r
    on (r.owner_id,r.id)=(h.owner_id,h.active_revision_id) where h.owner_id=new.owner_id and h.id=new.hand_id;
  if not found then raise foreign_key_violation; end if;
  select player_id into hero from public.hand_seats where owner_id=new.owner_id and revision_id=revision.id and seat_index=revision.hero_seat;
  if revision.mode<>session.mode or revision.currency is distinct from session.currency
    or revision.minor_scale is distinct from session.minor_scale or revision.tournament_id is distinct from session.tournament_id
    or (hero is distinct from session.hero_player_id and not (
      (hero is null and revision.namespace='live-logger' and session.namespace='live-logger') or
      exists(select 1 from public.hero_mappings where owner_id=new.owner_id and player_id=hero)
    )) then raise exception 'Incompatible session or hero' using errcode='23514'; end if;
  return new;
end;
$$;
create trigger check_library_membership before insert or update on public.session_hand_memberships
 for each row execute function poker_private.check_library_membership();

-- Recheck a retained assignment whenever publication changes the active hand.
create function poker_private.recheck_library_membership()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  update public.session_hand_memberships set session_id=session_id where owner_id=new.owner_id and hand_id=new.id;
  return new;
end;
$$;
create trigger recheck_library_membership after update of active_revision_id on public.hands
  for each row when (new.active_revision_id is distinct from old.active_revision_id and new.active_revision_id is not null)
  execute function poker_private.recheck_library_membership();

create or replace view public.live_recent_hands with(security_invoker=true) as
select m.session_id,o.hand_id,o.revision_id,o.observation,o.created_at
from public.live_hand_observations o join public.hands h
  on h.owner_id=o.owner_id and h.id=o.hand_id and h.active_revision_id=o.revision_id
join public.session_hand_memberships m on (m.owner_id,m.hand_id)=(h.owner_id,h.id);

create function public.set_hand_library_session(p_hand uuid,p_session uuid default null)
returns void language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); target public.sessions;
begin
  perform 1 from public.hands where owner_id=u and id=p_hand for update;
  if not found then raise insufficient_privilege; end if;
  if p_session is not null then
    select * into strict target from public.sessions where owner_id=u and id=p_session;
  end if;
  delete from public.session_hand_memberships where owner_id=u and hand_id=p_hand;
  if p_session is not null then
    insert into public.session_hand_memberships(session_id,hand_id,hero_player_id,namespace,mode,manual_override)
      values(target.id,p_hand,target.hero_player_id,target.namespace,target.mode,true);
  end if;
end;
$$;

create function public.set_hand_library_note(p_hand uuid,p_body text,p_tags text[])
returns void language plpgsql security invoker set search_path='' as $$
begin
  if not exists(select 1 from public.hands where owner_id=auth.uid() and id=p_hand) then raise insufficient_privilege; end if;
  if coalesce(length(p_body),0)>4000 or cardinality(p_tags)>16
    or exists(select 1 from unnest(p_tags) t where t is null or length(btrim(t)) not between 1 and 32) then
    raise exception 'Note or tags exceed limits' using errcode='22023';
  end if;
  -- A blank editable row suppresses the initial live observation note.
  insert into public.user_notes(hand_id,body,tags) values(p_hand,p_body,p_tags)
    on conflict(owner_id,hand_id) where hand_id is not null and player_id is null
    do update set body=excluded.body,tags=excluded.tags;
end;
$$;
create function public.resolve_hand_library_conflict(
  p_source uuid,p_expected uuid,p_decision text,p_evidence jsonb default null,p_players jsonb default '[]',p_tournament text default null
) returns uuid language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); source public.source_records; h public.hands; chosen uuid;
begin
  select * into strict source from public.source_records where owner_id=u and id=p_source and status in ('conflict','accepted','partial');
  select * into strict h from public.hands where owner_id=u and id=source.hand_id;
  perform pg_advisory_xact_lock(hashtextextended(u::text || '/' || h.namespace || '/' ||
    coalesce('native:' || h.native_hand_id,'key:' || h.idempotency_key),0));
  select * into strict h from public.hands where owner_id=u and id=source.hand_id for update;
  select revision_id into chosen from public.hand_conflict_resolutions where owner_id=u and source_record_id=p_source;
  if found then raise exception 'Conflict already resolved' using errcode='40001'; end if;
  if h.active_revision_id is distinct from p_expected or source.status<>'conflict'
    or p_decision not in ('keep','accept') then raise exception 'Hand changed' using errcode='40001'; end if;
  chosen := p_expected;
  if p_decision='accept' then
    if (p_evidence->'hand'->>'id')::uuid is distinct from h.id or
      (p_evidence->'revision'->>'source_record_id')::uuid is distinct from p_source or
      p_evidence->'hand'->>'namespace' is distinct from h.namespace or
      p_evidence->'hand'->>'native_hand_id' is distinct from h.native_hand_id or
      p_evidence->'revision'->>'origin' is distinct from 'import' then
      raise exception 'Invalid alternate provenance' using errcode='23514';
    end if;
    update public.source_records set status=case when p_evidence->'revision'->>'status'='complete' then 'accepted' else 'partial' end
      where owner_id=u and id=p_source;
    perform public.publish_poker_revision(p_evidence,p_expected,p_players,p_tournament);
    chosen := (p_evidence->'revision'->>'id')::uuid;
  end if;
  insert into public.hand_conflict_resolutions(source_record_id,hand_id,revision_id,decision) values(p_source,h.id,chosen,p_decision);
  return chosen;
end;
$$;

create function public.delete_hand_library_hand(p_hand uuid,p_expected uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
  delete from public.hands where owner_id=auth.uid() and id=p_hand and active_revision_id=p_expected;
  if not found then raise exception 'Hand changed or unavailable' using errcode='40001'; end if;
end;
$$;

revoke all on function public.set_hand_library_session(uuid,uuid),public.set_hand_library_note(uuid,text,text[]),
 public.resolve_hand_library_conflict(uuid,uuid,text,jsonb,jsonb,text),public.delete_hand_library_hand(uuid,uuid) from public,anon,authenticated;
grant execute on function public.set_hand_library_session(uuid,uuid),public.set_hand_library_note(uuid,text,text[]),
 public.resolve_hand_library_conflict(uuid,uuid,text,jsonb,jsonb,text),public.delete_hand_library_hand(uuid,uuid) to authenticated;

create view public.hand_library with(security_invoker=true) as
select h.id,h.owner_id,h.native_hand_id,h.namespace,h.mode,r.id revision_id,r.revision_no,r.origin,r.status,
  r.occurred_at,r.capacity,r.currency,r.tournament_id,coalesce(t.label,t.native_id) tournament,
  r.small_blind::text small,r.big_blind::text big,r.minor_scale,
  r.small_blind::text || '/' || r.big_blind::text stakes,
  hero.position,obs.hero_cards,obs.board,obs.board_runouts,
  case when obs.hero_cards[1] is not null and obs.hero_cards[2] is not null then
    case when rank_order.a>=rank_order.b then left(obs.hero_cards[1],1)||left(obs.hero_cards[2],1)
      else left(obs.hero_cards[2],1)||left(obs.hero_cards[1],1) end
    end starting_hand,
  case when obs.hero_cards[1] is not null and obs.hero_cards[2] is not null then
    case when rank_order.a=rank_order.b then 'pair'
      when right(obs.hero_cards[1],1)=right(obs.hero_cards[2],1) then 'suited' else 'offsuit' end end card_shape,
  m.session_id,s.label session_name,
  coalesce(n.body,live.observation->'draft'->>'notes','') note,
  coalesce(n.tags,array(select jsonb_array_elements_text(coalesce(live.observation->'draft'->'tags','[]')))) tags,
  case when net.asserted is not null then net.asserted::text when net.derived is not null then net.derived::text end net,
  case when net.asserted is not null then 'reported' when net.derived is not null then 'derived' end net_kind,
  case when coalesce(net.asserted,net.derived)>0 then 'profit' when coalesce(net.asserted,net.derived)<0 then 'loss'
    when coalesce(net.asserted,net.derived)=0 then 'even' end result,
  coalesce(net.asserted,net.derived) net_order,
  concat_ws(' ',h.native_hand_id,s.label,source.observed_metadata->>'table',live.observation->'defaults'->>'venue',
    coalesce(n.body,live.observation->'draft'->>'notes'),p.aliases) search_text,
  live.coverage
from public.hands h join public.hand_revisions r on (r.owner_id,r.id)=(h.owner_id,h.active_revision_id)
left join public.hand_seats hero on (hero.owner_id,hero.revision_id,hero.seat_index)=(h.owner_id,r.id,r.hero_seat)
left join public.source_records source on (source.owner_id,source.id)=(h.owner_id,r.source_record_id)
left join public.tournaments t on (t.owner_id,t.id)=(h.owner_id,r.tournament_id)
left join lateral(select session_id from public.session_hand_memberships where owner_id=h.owner_id and hand_id=h.id order by manual_override desc,id limit 1) m on true
left join public.sessions s on (s.owner_id,s.id)=(h.owner_id,m.session_id)
left join public.user_notes n on (n.owner_id,n.hand_id)=(h.owner_id,h.id) and n.player_id is null
left join lateral(select observation,coverage from public.live_hand_observations where owner_id=h.owner_id and hand_id=h.id
  and (r.namespace='live-logger' or revision_id=r.id) order by created_at desc limit 1) live on true
left join lateral (select
  array[max(card) filter(where seat_index=r.hero_seat and slot=1),max(card) filter(where seat_index=r.hero_seat and slot=2)] hero_cards,
  array[max(card) filter(where runout=0 and slot=1),max(card) filter(where runout=0 and slot=2),
    max(card) filter(where runout=0 and slot=3),max(card) filter(where runout=0 and slot=4),max(card) filter(where runout=0 and slot=5)] board,
  max(runout) board_runouts
  from public.observed_cards where owner_id=h.owner_id and revision_id=r.id) obs on true
left join lateral(select strpos('23456789TJQKA',left(obs.hero_cards[1],1)) a,strpos('23456789TJQKA',left(obs.hero_cards[2],1)) b) rank_order on true
left join lateral(select string_agg(coalesce(i.alias,i.source_key),' ') aliases from public.hand_seats a
  join public.player_identities i on (i.owner_id,i.id)=(a.owner_id,a.player_id) where a.owner_id=h.owner_id and a.revision_id=r.id) p on true
left join lateral(select
  count(*) filter(where kind in ('post','call','bet','raise','all_in') and contributed is null or kind='return' and returned is null) unknown,
  coalesce(sum(contributed) filter(where seat_index=r.hero_seat),0)-coalesce(sum(returned) filter(where seat_index=r.hero_seat),0) paid,
  coalesce(sum(contributed),0)-coalesce(sum(returned),0) gross
  from public.hand_events where owner_id=h.owner_id and revision_id=r.id) bets on true
left join lateral(select count(*) awards,count(*) filter(where amount is null) unknown,coalesce(sum(amount),0) total,
  coalesce(sum(amount) filter(where seat_index=r.hero_seat),0) received from public.pot_awards where owner_id=h.owner_id and revision_id=r.id) payout on true
left join lateral(select sum(coalesce(rake,0)+coalesce(fees,0)) deductions from public.pots where owner_id=h.owner_id and revision_id=r.id) costs on true
left join lateral(select
  case when live.observation->'draft'->>'net' ~ '^-?[0-9]{1,19}(\.[0-9]{1,6})?$'
    then (live.observation->'draft'->>'net')::numeric * power(10::numeric,coalesce(r.minor_scale,0)) end asserted,
  case when r.status='complete' and r.hero_seat is not null and bets.unknown=0 and payout.awards>0 and payout.unknown=0
    and bets.gross=payout.total+coalesce(costs.deductions,0) then payout.received-bets.paid end derived) net on true;
revoke all on public.hand_library from public,anon,authenticated;
grant select on public.hand_library to authenticated;
