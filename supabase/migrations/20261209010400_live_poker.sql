create unique index one_active_live_session on public.sessions(owner_id)
where namespace='live-logger' and ended_at is null;

create table public.live_session_details (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  session_id uuid not null,
  hero_player_id uuid not null,
  namespace text not null default 'live-logger' check(namespace='live-logger'),
  mode public.poker_mode not null,
  version integer not null default 0 check(version>=0),
  last_request uuid,
  settings jsonb not null check(jsonb_typeof(settings)='object' and octet_length(settings::text)<=32768),
  unique(owner_id,session_id),
  foreign key(owner_id,session_id,hero_player_id,namespace,mode)
    references public.sessions(owner_id,id,hero_player_id,namespace,mode) on delete cascade
);
create table public.live_hand_observations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  session_id uuid not null,
  hand_id uuid not null,
  revision_id uuid not null,
  request_id uuid not null,
  coverage text not null check(coverage in ('selective_live_hand','partial_live_note')),
  observation jsonb not null check(jsonb_typeof(observation)='object' and octet_length(observation::text)<=32768),
  created_at timestamptz not null default now(),
  unique(owner_id,request_id),
  unique(owner_id,revision_id),
  foreign key(owner_id,session_id) references public.live_session_details(owner_id,session_id) on delete cascade,
  foreign key(owner_id,hand_id) references public.hands(owner_id,id) on delete cascade,
  foreign key(owner_id,revision_id) references public.hand_revisions(owner_id,id) on delete cascade
);
create index live_observations_by_session on public.live_hand_observations(owner_id,session_id,created_at desc);
alter table public.live_session_details enable row level security;
alter table public.live_hand_observations enable row level security;
revoke all on public.live_session_details,public.live_hand_observations from public,anon,authenticated;
grant select on public.live_session_details,public.live_hand_observations to authenticated;
grant insert(session_id,hero_player_id,mode,settings) on public.live_session_details to authenticated;
grant update(version,last_request,settings) on public.live_session_details to authenticated;
grant insert(session_id,hand_id,revision_id,request_id,coverage,observation) on public.live_hand_observations to authenticated;
create policy live_session_owner on public.live_session_details to authenticated
  using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy live_observation_owner on public.live_hand_observations to authenticated
  using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));

create function public.start_live_session(p_id uuid,p_mode public.poker_mode,p_settings jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); hero uuid; tour uuid;
begin
  if u is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text || '/live-session',0));
  if exists(select 1 from public.live_session_details where owner_id=u and session_id=p_id) then return; end if;
  insert into public.player_identities(namespace,source_key,alias) values('live-logger','hero','Hero')
    on conflict(owner_id,namespace,source_key) do nothing;
  select id into strict hero from public.player_identities where owner_id=u and namespace='live-logger' and source_key='hero';
  insert into public.hero_mappings(namespace,player_id) values('live-logger',hero) on conflict do nothing;
  if p_mode='tournament' then
    insert into public.tournaments(namespace,label) values('live-logger',p_settings->>'venue') returning id into tour;
  end if;
  insert into public.sessions(id,namespace,mode,hero_player_id,label,started_at,currency,minor_scale,tournament_id)
  values(p_id,'live-logger',p_mode,hero,p_settings->>'venue',now(),
    case when p_mode='cash' then p_settings->>'currency' end,
    case when p_mode='cash' then (p_settings->>'scale')::smallint end,tour);
  insert into public.live_session_details(session_id,hero_player_id,mode,settings) values(p_id,hero,p_mode,p_settings);
end;
$$;

create function public.update_live_session(p_session uuid,p_version integer,p_request uuid,p_settings jsonb,p_end boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); detail public.live_session_details;
begin
  select * into strict detail from public.live_session_details where owner_id=u and session_id=p_session for update;
  if detail.last_request=p_request then return; end if;
  if detail.version<>p_version then raise exception 'Session changed' using errcode='40001'; end if;
  update public.live_session_details set version=version+1,last_request=p_request,settings=p_settings
    where owner_id=u and session_id=p_session;
  update public.sessions set label=p_settings->>'venue',ended_at=case when p_end then coalesce(ended_at,now()) else ended_at end
    where owner_id=u and id=p_session;
end;
$$;

create function public.save_live_hand(p_session uuid,p_version integer,p_request uuid,p_expected uuid,p_evidence jsonb,p_observation jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); detail public.live_session_details; active public.sessions; observed public.live_hand_observations; saved_hand uuid; rev uuid;
begin
  select * into strict detail from public.live_session_details where owner_id=u and session_id=p_session for update;
  select * into observed from public.live_hand_observations where owner_id=u and request_id=p_request;
  if found then
    if observed.session_id<>p_session then raise insufficient_privilege; end if;
    return observed.hand_id;
  end if;
  select * into strict active from public.sessions where owner_id=u and id=p_session;
  if p_evidence->'revision'->>'origin' is distinct from 'manual'
    or p_evidence->'revision'->>'status' is distinct from 'partial'
    or p_evidence->'hand'->>'namespace' is distinct from 'live-logger'
    or p_evidence->'hand'->>'mode' is distinct from active.mode::text then
    raise exception 'Invalid live evidence' using errcode='22023';
  end if;
  if p_expected is null then
    if detail.version<>p_version or active.ended_at is not null then
      raise exception 'Session settings changed or session ended' using errcode='40001';
    end if;
    if exists(select 1 from public.hands where owner_id=u and id=(p_evidence->'hand'->>'id')::uuid) then
      raise exception 'Hand already exists' using errcode='40001';
    end if;
  elsif not exists(select 1 from public.hands h join public.session_hand_memberships m on (h.owner_id,h.id)=(m.owner_id,m.hand_id)
    where h.owner_id=u and h.id=(p_evidence->'hand'->>'id')::uuid and m.session_id=p_session and h.active_revision_id=p_expected) then
    raise exception 'Hand changed or belongs to another session' using errcode='40001';
  end if;
  saved_hand := public.publish_poker_revision(p_evidence,p_expected);
  rev := (p_evidence->'revision'->>'id')::uuid;
  insert into public.session_hand_memberships(session_id,hand_id,hero_player_id,namespace,mode,manual_override)
    values(p_session,saved_hand,active.hero_player_id,active.namespace,active.mode,true) on conflict do nothing;
  insert into public.live_hand_observations(session_id,hand_id,revision_id,request_id,coverage,observation)
    values(p_session,saved_hand,rev,p_request,p_observation->>'coverage',p_observation);
  return saved_hand;
end;
$$;

revoke all on function public.start_live_session(uuid,public.poker_mode,jsonb),
  public.update_live_session(uuid,integer,uuid,jsonb,boolean),
  public.save_live_hand(uuid,integer,uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.start_live_session(uuid,public.poker_mode,jsonb),
  public.update_live_session(uuid,integer,uuid,jsonb,boolean),
  public.save_live_hand(uuid,integer,uuid,uuid,jsonb,jsonb) to authenticated;
