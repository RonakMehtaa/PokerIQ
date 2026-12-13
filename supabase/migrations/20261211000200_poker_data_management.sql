create table public.poker_data_operations (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  scope text not null check(scope in ('import','hand','session','imported','manual','reset')),
  target uuid,
  phase text not null default 'database' check(phase in ('database','storage','complete')),
  impact jsonb not null,
  removed_hands integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.poker_data_operations enable row level security;
revoke all on public.poker_data_operations from public,anon,authenticated;
grant select on public.poker_data_operations to authenticated;
create policy owner_scope on public.poker_data_operations for select to authenticated using(owner_id=(select auth.uid()));

create table poker_private.data_cleanup_objects (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  bucket text not null,
  path text not null,
  primary key(owner_id,bucket,path)
);
alter table poker_private.data_cleanup_objects enable row level security;

create function public.poker_data_available()
returns boolean language sql volatile security definer set search_path='' as $$
  select auth.uid() is not null and pg_try_advisory_xact_lock_shared(hashtextextended('poker-data/'||auth.uid()::text,0))
    and not exists(select 1 from public.poker_data_operations where owner_id=auth.uid() and phase<>'complete')
$$;
revoke all on function public.poker_data_available() from public,anon;
grant execute on function public.poker_data_available() to authenticated;

create function poker_private.guard_poker_data_operation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then return null; end if;
  if exists(select 1 from public.poker_data_operations where owner_id=auth.uid()
      and phase<>'complete' and id::text=current_setting('pokeriq.cleanup_job',true)) then return null; end if;
  if not public.poker_data_available() then
    raise exception 'Account poker data is undergoing cleanup' using errcode='55000';
  end if;
  return null;
end;
$$;

-- An account undergoing cleanup has no intermediate analytical snapshot.
do $$
declare tab text;
begin
  foreach tab in array array[
    'all_in_awards','all_in_runs','archive_restore_jobs','calculation_versions','generated_note_evidence',
    'hand_conflict_resolutions','hand_events','hand_revisions','hand_seats','hand_study_notes',
    'hand_study_reviews','hands','hero_mappings','import_batch_files','import_batches','import_diagnostics',
    'import_file_records','live_hand_observations','live_session_details','metric_evidence',
    'metric_revision_runs','observed_cards','player_identities','player_source_identifiers',
    'pot_awards','pot_eligibility','pots','saved_report_definitions','session_hand_memberships','sessions',
    'source_artifacts','source_records','study_collection_hands','study_collections','study_diagnostic_reviews',
    'tournament_entries','tournaments','user_notes'
  ] loop
    execute format('create trigger guard_poker_data_operation before insert or update or delete on public.%I
      for each statement execute function poker_private.guard_poker_data_operation()',tab);
    execute format('create policy poker_data_available on public.%I as restrictive for all to authenticated
      using ((select public.poker_data_available())) with check ((select public.poker_data_available()))',tab);
  end loop;
end;
$$;

create function poker_private.scoped_poker_hands(p_owner uuid,p_scope text,p_target uuid)
returns setof uuid language sql stable set search_path='' as $$
  select h.id from public.hands h
  join public.hand_revisions initial on (initial.owner_id, initial.hand_id, initial.revision_no)=(h.owner_id,h.id,1)
  where h.owner_id=p_owner and (
    p_scope='reset' or
    (p_scope='manual' and initial.origin<>'import') or
    (p_scope='imported' and initial.origin='import') or
    (p_scope='hand' and h.id=p_target and initial.origin='import') or
    (p_scope='import' and initial.origin='import' and exists(
      select 1 from public.source_records s join public.import_file_records r on (r.owner_id,r.source_record_id)=(s.owner_id,s.id)
      join public.import_batch_files f on (f.owner_id,f.id)=(r.owner_id,r.file_id)
      where s.owner_id=p_owner and s.hand_id=h.id and f.batch_id=p_target
    ) and not exists(
      select 1 from public.source_records s join public.import_file_records r on (r.owner_id,r.source_record_id)=(s.owner_id,s.id)
      join public.import_batch_files f on (f.owner_id,f.id)=(r.owner_id,r.file_id)
      where s.owner_id=p_owner and s.hand_id=h.id and f.batch_id<>p_target
    ))
  )
$$;

create function public.poker_data_preview(p_scope text default null,p_target uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid := auth.uid();
declare v_result jsonb;
declare v_operation public.poker_data_operations;
begin
  if v_owner is null then raise insufficient_privilege; end if;
  select * into v_operation from public.poker_data_operations where owner_id=v_owner;
  if v_operation.phase in ('database','storage') then
    return jsonb_build_object('operation',to_jsonb(v_operation)-'owner_id');
  end if;
  if p_scope is null then
    select jsonb_build_object(
      'Imported hands',(select count(*) from poker_private.scoped_poker_hands(v_owner,'imported',null)),
      'Manually recorded hands',(select count(*) from poker_private.scoped_poker_hands(v_owner,'manual',null)),
      'Sessions',(select count(*) from public.sessions where owner_id=v_owner),
      'Import batches',(select count(*) from public.import_batches where owner_id=v_owner and namespace='hand-history'),
      'Original artifacts',(select count(*) from public.source_artifacts where owner_id=v_owner),
      'Player identities',(select count(*) from public.player_identities where owner_id=v_owner),
      'Saved reports',(select count(*) from public.saved_report_definitions where owner_id=v_owner),
      'Study collections',(select count(*) from public.study_collections where owner_id=v_owner),
      'Notes',(select count(*) from public.user_notes where owner_id=v_owner) +
              (select count(*) from public.hand_study_notes where owner_id=v_owner),
      'Pending statistics',(select count(*) from public.hands h where h.owner_id=v_owner and h.active_revision_id is not null
                            and (select count(*) from public.metric_revision_runs m where m.owner_id=v_owner
                                 and m.revision_id=h.active_revision_id and m.status='ready') < 2),
      'Original bytes',(select coalesce(sum(coalesce(byte_size,octet_length(original_bytes))),0) from public.source_artifacts where owner_id=v_owner)
    ) into v_result;
    return jsonb_build_object('counts',v_result,
      'imports',coalesce((select jsonb_agg(to_jsonb(t)) from (
        select b.id,b.created_at,(select min(f.file_name) from public.import_batch_files f where f.owner_id=v_owner and f.batch_id=b.id) label
        from public.import_batches b where b.owner_id=v_owner and b.namespace='hand-history' order by b.created_at desc limit 50
      ) t),'[]'::jsonb),
      'sessions',coalesce((select jsonb_agg(to_jsonb(t)) from (
        select id,started_at as created_at,label from public.sessions where owner_id=v_owner order by started_at desc limit 50
      ) t),'[]'::jsonb));
  end if;
  if p_scope not in ('import','hand','session','imported','manual','reset') or
     (p_scope in ('import','hand','session')) is distinct from (p_target is not null)
  then raise exception 'Invalid deletion scope' using errcode='22023'; end if;
  if (p_scope='import' and not exists(select 1 from public.import_batches where owner_id=v_owner and id=p_target and namespace='hand-history')) or
     (p_scope='session' and not exists(select 1 from public.sessions where owner_id=v_owner and id=p_target)) or
     (p_scope='hand' and not exists(select 1 from poker_private.scoped_poker_hands(v_owner,p_scope,p_target)))
  then raise exception 'Selection unavailable' using errcode='P0002'; end if;
  with affected as materialized (select poker_private.scoped_poker_hands(v_owner,p_scope,p_target) id)
  select jsonb_build_object(
    'Hands',(select count(*) from affected),
    'Revisions',(select count(*) from public.hand_revisions where owner_id=v_owner and hand_id in (select id from affected)),
    'Study notes',(select count(*) from public.hand_study_notes where owner_id=v_owner and hand_id in (select id from affected)),
    'Session links',(select count(*) from public.session_hand_memberships where owner_id=v_owner and
        (p_scope='reset' or (p_scope='session' and session_id=p_target) or hand_id in (select id from affected))),
    'Session records',(select count(*) from public.sessions where owner_id=v_owner and
        (p_scope='reset' or (p_scope='session' and id=p_target))),
    'Import batches',(select count(*) from public.import_batches where owner_id=v_owner and
        (p_scope='reset' or (p_scope='import' and id=p_target))),
    'Original artifacts',(select count(*) from public.source_artifacts where owner_id=v_owner and p_scope='reset'),
    'Saved reports',(select count(*) from public.saved_report_definitions where owner_id=v_owner and p_scope='reset'),
    'Study collections',(select count(*) from public.study_collections where owner_id=v_owner and p_scope='reset')
  ) into v_result;
  return jsonb_build_object('preview',v_result);
end;
$$;

create function public.start_poker_data_operation(p_scope text,p_target uuid,p_confirmation text,p_preview jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid := auth.uid();
declare v_id uuid;
declare v_impact jsonb;
begin
  if v_owner is null then raise insufficient_privilege; end if;
  if p_confirmation is distinct from (case when p_scope='reset' then 'RESET MY POKER DATA' else 'DELETE POKER DATA' end) then
    raise exception 'Confirmation is required' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('poker-data/'||v_owner::text,0));
  if exists(select 1 from public.poker_data_operations where owner_id=v_owner and phase<>'complete')
    then raise exception 'Cleanup already in progress' using errcode='55000'; end if;
  v_impact := public.poker_data_preview(p_scope,p_target)->'preview';
  if v_impact is null or v_impact is distinct from p_preview then
    raise exception 'The affected records have changed' using errcode='40001';
  end if;
  insert into public.poker_data_operations(owner_id,scope,target,impact)
    values(v_owner,p_scope,p_target,v_impact)
    on conflict(owner_id) do update set id=excluded.id,scope=excluded.scope,target=excluded.target,
      impact=excluded.impact,phase='database',removed_hands=0,updated_at=now()
    returning id into v_id;
  return v_id;
end;
$$;

create function public.advance_poker_data_operation(p_operation uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid := auth.uid();
declare job public.poker_data_operations;
declare v_removed integer;
declare v_objects jsonb;
declare v_unused uuid[];
begin
  if v_owner is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended('poker-data/'||v_owner::text,0));
  select * into strict job from public.poker_data_operations where owner_id=v_owner and id=p_operation for update;
  perform set_config('pokeriq.cleanup_job',job.id::text,true);
  if job.phase='database' then
    delete from public.hands where owner_id=v_owner and id in
      (select poker_private.scoped_poker_hands(v_owner,job.scope,job.target) limit 50);
    get diagnostics v_removed = row_count;
    update public.poker_data_operations set removed_hands=removed_hands+v_removed,updated_at=now()
      where owner_id=v_owner returning * into job;
    if v_removed > 0 then return jsonb_build_object('operation',to_jsonb(job)-'owner_id'); end if;
    if job.scope='session' then
      delete from public.sessions where owner_id=v_owner and id=job.target;
    elsif job.scope='import' then
      -- Canonical revision provenance can still reference an original even when
      -- another retained import discovered the same hand through a different file.
      select array_agg(a.id) into v_unused from public.source_artifacts a
      where a.owner_id=v_owner and a.import_batch_id=job.target and not exists(
        select 1 from public.import_batch_files f where f.owner_id=v_owner and f.artifact_id=a.id and f.batch_id<>job.target
      ) and not exists(
        select 1 from public.source_records r where r.owner_id=v_owner and r.artifact_id=a.id and
          (r.hand_id is not null or exists(select 1 from public.tournament_entries e where e.owner_id=v_owner and e.source_record_id=r.id))
      );
      insert into poker_private.data_cleanup_objects(owner_id,bucket,path)
        select v_owner,'hand-history-originals',storage_path from public.source_artifacts
        where owner_id=v_owner and id=any(v_unused) and storage_path is not null on conflict do nothing;
      update public.source_artifacts a set import_batch_id=(
        select f.batch_id from public.import_batch_files f where f.owner_id=v_owner
          and f.artifact_id=a.id and f.batch_id<>job.target order by f.batch_id limit 1
      ) where a.owner_id=v_owner and a.import_batch_id=job.target;
      delete from public.import_batches where owner_id=v_owner and id=job.target;
      delete from public.source_artifacts where owner_id=v_owner and id=any(v_unused);
    elsif job.scope='reset' then
      delete from public.sessions where owner_id=v_owner;
      delete from public.tournaments where owner_id=v_owner;
      delete from public.archive_restore_jobs where owner_id=v_owner;
      delete from public.study_diagnostic_reviews where owner_id=v_owner;
      delete from public.study_collections where owner_id=v_owner;
      delete from public.saved_report_definitions where owner_id=v_owner;
      delete from public.user_notes where owner_id=v_owner;
      delete from public.generated_note_evidence where owner_id=v_owner;
      delete from public.player_identities where owner_id=v_owner;
      delete from public.calculation_versions where owner_id=v_owner;
      delete from public.import_batch_files where owner_id=v_owner;
      delete from public.source_artifacts where owner_id=v_owner;
      delete from public.import_batches where owner_id=v_owner;
      delete from poker_private.archive_deleted_hands where owner_id=v_owner;
    end if;
    update public.poker_data_operations set phase='storage',updated_at=now()
      where owner_id=v_owner returning * into job;
  end if;
  if job.phase='storage' then
    if job.scope='reset' then
      insert into poker_private.data_cleanup_objects(owner_id,bucket,path)
      select v_owner,bucket_id,name from storage.objects where bucket_id in ('hand-history-originals','pokeriq-archives') and
        split_part(name,'/',1)=v_owner::text on conflict do nothing;
    end if;
    delete from poker_private.data_cleanup_objects q where q.owner_id=v_owner and not exists
      (select 1 from storage.objects s where s.bucket_id=q.bucket and s.name=q.path);
    select jsonb_agg(jsonb_build_object('bucket',bucket,'path',path)) into v_objects from (
      select bucket,path from poker_private.data_cleanup_objects where owner_id=v_owner order by bucket,path limit 25
    ) pending;
    if v_objects is null then
      update public.poker_data_operations set phase='complete',updated_at=now()
        where owner_id=v_owner returning * into job;
    end if;
  end if;
  return jsonb_build_object('operation',to_jsonb(job)-'owner_id','objects',coalesce(v_objects,'[]'::jsonb));
end;
$$;

create function public.original_cleanup_allowed(p_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from poker_private.data_cleanup_objects q
    where q.owner_id=auth.uid() and q.bucket='hand-history-originals' and q.path=p_path)
$$;
create policy hand_history_object_cleanup on storage.objects for delete to authenticated using(
  bucket_id='hand-history-originals' and (select public.original_cleanup_allowed(name))
);

revoke all on function public.poker_data_preview(text,uuid),public.start_poker_data_operation(text,uuid,text,jsonb),
  public.advance_poker_data_operation(uuid),public.original_cleanup_allowed(text) from public,anon;
grant execute on function public.poker_data_preview(text,uuid),public.start_poker_data_operation(text,uuid,text,jsonb),
  public.advance_poker_data_operation(uuid),public.original_cleanup_allowed(text) to authenticated;
