alter table public.import_batches drop constraint import_batches_status_check;
alter table public.import_batches add constraint import_batches_status_check
  check (status in ('pending', 'processing', 'complete', 'complete_with_issues', 'failed'));

alter table public.source_artifacts alter column original_bytes drop not null;
alter table public.source_artifacts add column storage_path text, add column byte_size integer;
alter table public.source_artifacts add constraint source_artifact_backing check (
  (storage_path is null and original_bytes is not null and byte_size is null) or
  (original_bytes is null and storage_path is not null and storage_path = owner_id::text || '/' || content_sha256 || '.txt'
   and byte_size is not null and byte_size between 1 and 1048576)
);
grant insert (storage_path, byte_size) on public.source_artifacts to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('hand-history-originals', 'hand-history-originals', false, 1048576, array['text/plain']);

create policy hand_history_object_read on storage.objects for select to authenticated using (
  bucket_id = 'hand-history-originals' and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{64}\.txt$')
);
create policy hand_history_object_write on storage.objects for insert to authenticated with check (
  bucket_id = 'hand-history-originals' and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{64}\.txt$')
);

create table public.import_batch_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  batch_id uuid not null,
  file_index smallint not null check (file_index between 0 and 3),
  file_name text not null check (char_length(file_name) between 5 and 120 and file_name ilike '%.txt'),
  byte_size integer not null check (byte_size between 1 and 1048576),
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  artifact_id uuid,
  status text not null default 'pending' check (status in ('pending','processing','complete','failed')),
  source_format text,
  file_issue text,
  duplicate_file boolean not null default false,
  record_count integer not null default 0 check (record_count between 0 and 100),
  next_record integer not null default 0 check (next_record between 0 and record_count),
  unique (owner_id, id),
  unique (owner_id, batch_id, file_index),
  foreign key (owner_id, batch_id) references public.import_batches(owner_id,id) on delete cascade,
  foreign key (owner_id, artifact_id) references public.source_artifacts(owner_id,id)
);

create table public.import_file_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  file_id uuid not null,
  record_index integer not null check (record_index between 0 and 99),
  source_record_id uuid not null,
  status text not null check (status in ('accepted','partial','duplicate','conflict','rejected','unsupported')),
  unique (owner_id, file_id, record_index),
  foreign key (owner_id,file_id) references public.import_batch_files(owner_id,id) on delete cascade,
  foreign key (owner_id,source_record_id) references public.source_records(owner_id,id) on delete cascade
);
create index import_batches_recent on public.import_batches(owner_id, created_at desc);
create index import_file_records_by_source on public.import_file_records(owner_id,source_record_id);
alter table public.source_records add column observed_metadata jsonb not null default '{}' check (
  jsonb_typeof(observed_metadata) = 'object' and octet_length(observed_metadata::text) <= 32768
);
grant insert (observed_metadata) on public.source_records to authenticated;

do $$
declare relation_name text;
begin
  foreach relation_name in array array['import_batch_files','import_file_records'] loop
    execute format('alter table public.%I enable row level security', relation_name);
    execute format('revoke all on public.%I from public, anon, authenticated', relation_name);
    execute format('grant select on public.%I to authenticated', relation_name);
    execute format('create policy owner_scope on public.%I for all to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)', relation_name);
  end loop;
end;
$$;
grant insert (batch_id,file_index,file_name,byte_size,content_sha256) on public.import_batch_files to authenticated;
grant update (artifact_id,status,source_format,file_issue,duplicate_file,record_count,next_record) on public.import_batch_files to authenticated;
grant insert (file_id,record_index,source_record_id,status) on public.import_file_records to authenticated;

create function public.start_hand_import(p_id uuid, p_files jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid := auth.uid();
begin
  if v_owner is null then raise insufficient_privilege; end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) not between 1 and 4 then
    raise exception 'Invalid file manifest' using errcode = '22023';
  end if;
  insert into public.import_batches(id,namespace,idempotency_key,requested_parser_version)
    values(p_id,'hand-history',p_id::text,'m3.2') on conflict (id) do nothing;
  if not exists (select 1 from public.import_batches where owner_id=v_owner and id=p_id and namespace='hand-history') then
    raise insufficient_privilege;
  end if;
  insert into public.import_batch_files(batch_id,file_index,file_name,byte_size,content_sha256)
  select p_id,(ordinality-1)::smallint,item->>'name',(item->>'size')::integer,item->>'sha256'
  from jsonb_array_elements(p_files) with ordinality as f(item,ordinality)
  on conflict (owner_id,batch_id,file_index) do nothing;
  if p_files is distinct from (
    select jsonb_agg(jsonb_build_object('name',file_name,'size',byte_size,'sha256',content_sha256) order by file_index)
    from public.import_batch_files where owner_id=v_owner and batch_id=p_id
  ) then raise exception 'Conflicting file manifest' using errcode = '22023'; end if;
  return p_id;
end;
$$;

create function public.refresh_hand_import(p_batch uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid := auth.uid();
declare v_status text;
begin
  perform 1 from public.import_batches where owner_id=v_owner and id=p_batch and namespace='hand-history' for update;
  if not found then raise insufficient_privilege; end if;
  select case
    when bool_and(status='failed') then 'failed'
    when bool_and(status in ('complete','failed')) then
      case when bool_or(status='failed') or exists (
        select 1 from public.import_file_records r join public.import_batch_files f
          on (f.owner_id,f.id)=(r.owner_id,r.file_id)
        where r.owner_id=v_owner and f.batch_id=p_batch and r.status not in ('accepted','duplicate')
      ) then 'complete_with_issues' else 'complete' end
    when bool_and(status='pending') then 'pending'
    else 'processing'
  end into v_status from public.import_batch_files where owner_id=v_owner and batch_id=p_batch;
  update public.import_batches set status=v_status where owner_id=v_owner and id=p_batch;
end;
$$;

create function public.prepare_hand_import_file(p_file uuid, p_count integer, p_format text, p_issue text default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid := auth.uid();
declare v_file public.import_batch_files;
declare v_artifact uuid;
declare v_path text;
declare v_duplicate boolean;
begin
  select * into strict v_file from public.import_batch_files where owner_id=v_owner and id=p_file for update;
  if v_file.status <> 'pending' then return; end if;
  if p_issue is not null then
    if p_issue not in ('invalid_utf8','binary_input','empty_input','record_count_limit') then
      raise exception 'Unknown file issue' using errcode = '22023';
    end if;
    update public.import_batch_files set status='failed',file_issue=p_issue where owner_id=v_owner and id=p_file;
  else
    if p_count is null or p_count not between 1 and 100 then raise exception 'Invalid record count' using errcode = '22023'; end if;
    v_path := v_owner::text || '/' || v_file.content_sha256 || '.txt';
    -- The application hashes a complete authenticated download before calling this RPC.
    if not exists (select 1 from storage.objects where bucket_id='hand-history-originals' and name=v_path
                   and metadata->>'size'=v_file.byte_size::text)
      and not exists (select 1 from public.source_artifacts where owner_id=v_owner and content_sha256=v_file.content_sha256
                      and octet_length(original_bytes)=v_file.byte_size)
    then raise exception 'Artifact upload is missing' using errcode = '22023'; end if;
    insert into public.source_artifacts(import_batch_id,content_sha256,file_name,declared_format,provenance_attestation,storage_path,byte_size)
    values (v_file.batch_id,v_file.content_sha256,v_file.file_name,p_format,'owned-completed-hands-v1',v_path,v_file.byte_size)
    on conflict (owner_id,content_sha256) do nothing returning id into v_artifact;
    v_duplicate := v_artifact is null;
    if v_duplicate then
      select id into strict v_artifact from public.source_artifacts where owner_id=v_owner and content_sha256=v_file.content_sha256;
    end if;
    update public.import_batch_files set artifact_id=v_artifact,source_format=p_format,status='processing',
      duplicate_file=v_duplicate,record_count=p_count where owner_id=v_owner and id=p_file;
  end if;
  perform public.refresh_hand_import(v_file.batch_id);
end;
$$;

-- Publishes a canonical evidence graph in the caller's transaction. Import
-- callers resolve the source record first and always compare against null.
create function public.publish_poker_revision(
  p_evidence jsonb, p_expected uuid default null, p_players jsonb default '[]', p_tournament text default null
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid := auth.uid();
declare v_request public.hands := jsonb_populate_record(null::public.hands,p_evidence->'hand');
declare v_hand public.hands;
declare v_revision public.hand_revisions := jsonb_populate_record(null::public.hand_revisions,p_evidence->'revision');
declare v_player record;
declare v_player_id uuid;
declare v_player_ids jsonb := '{}';
declare v_hero uuid;
declare v_tournament uuid;
declare v_number integer;
declare v_pot jsonb;
begin
  if v_owner is null then raise insufficient_privilege; end if;
  if octet_length(p_evidence::text) > 1048576 or jsonb_array_length(p_players)>10
    or jsonb_array_length(p_evidence->'seats') > 10 or jsonb_array_length(p_evidence->'events') > 1024
    or jsonb_array_length(p_evidence->'cards') > 100 or jsonb_array_length(p_evidence->'pots') > 10
    or jsonb_array_length(p_evidence->'diagnostics') > 1024 then
    raise exception 'Evidence exceeds transaction limits' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || '/' || v_request.namespace || '/' ||
    coalesce('native:' || v_request.native_hand_id,'key:' || v_request.idempotency_key),0));
  select * into v_hand from public.hands where owner_id=v_owner and namespace=v_request.namespace
    and ((v_request.native_hand_id is not null and native_hand_id=v_request.native_hand_id)
      or (v_request.native_hand_id is null and idempotency_key=v_request.idempotency_key)) for update;
  if not found then
    if p_expected is not null then raise exception 'Active revision changed' using errcode = '40001'; end if;
    insert into public.hands(id,namespace,native_hand_id,idempotency_key,mode)
    values(v_request.id,v_request.namespace,v_request.native_hand_id,v_request.idempotency_key,v_request.mode)
    returning * into v_hand;
  elsif v_hand.active_revision_id is distinct from p_expected or v_hand.mode<>v_request.mode then
    raise exception 'Active revision changed' using errcode = '40001';
  end if;

  if v_revision.origin='import' then
    if not exists(select 1 from public.source_records where owner_id=v_owner and id=v_revision.source_record_id
                  and status in ('accepted','partial') and (hand_id is null or hand_id=v_hand.id)) then
      raise exception 'Import provenance is required' using errcode = '23514';
    end if;
  elsif v_revision.source_record_id is not null then
    raise exception 'Unexpected import provenance' using errcode = '23514';
  end if;
  for v_player in select * from jsonb_to_recordset(p_players) as p(token uuid, source_key text, alias text) order by source_key loop
    insert into public.player_identities(namespace,source_key,alias)
      values(v_hand.namespace,v_player.source_key,v_player.alias)
      on conflict (owner_id,namespace,source_key) do nothing returning id into v_player_id;
    if v_player_id is null then
      select id into strict v_player_id from public.player_identities where owner_id=v_owner and namespace=v_hand.namespace and source_key=v_player.source_key;
    end if;
    insert into public.player_source_identifiers(namespace,player_id,identifier_kind,identifier)
      values(v_hand.namespace,v_player_id,'source-player',v_player.source_key)
      on conflict (owner_id,namespace,identifier_kind,identifier) do nothing;
    v_player_ids := v_player_ids || jsonb_build_object(v_player.token::text,v_player_id);
  end loop;
  v_tournament := v_revision.tournament_id;
  if p_tournament is not null then
    insert into public.tournaments(namespace,native_id) values(v_hand.namespace,p_tournament)
      on conflict(owner_id,namespace,native_id) do nothing returning id into v_tournament;
    if v_tournament is null then
      select id into strict v_tournament from public.tournaments where owner_id=v_owner and namespace=v_hand.namespace and native_id=p_tournament;
    end if;
  end if;
  select revision_no + 1 into v_number from public.hand_revisions where owner_id=v_owner and id=p_expected;
  insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,previous_revision_id,status,origin,
    source_record_id,occurred_at,source_timezone,source_offset_minutes,capacity,button_seat,hero_seat,
    small_blind,big_blind,ante,runout_count,currency,minor_scale,tournament_id)
  values(v_revision.id,v_hand.id,v_hand.namespace,v_hand.mode,coalesce(v_number,1),p_expected,v_revision.status,v_revision.origin,
    v_revision.source_record_id,v_revision.occurred_at,v_revision.source_timezone,v_revision.source_offset_minutes,
    v_revision.capacity,v_revision.button_seat,v_revision.hero_seat,v_revision.small_blind,v_revision.big_blind,v_revision.ante,
    v_revision.runout_count,v_revision.currency,v_revision.minor_scale,v_tournament);
  insert into public.hand_seats(revision_id,capacity,seat_index,player_id,position,position_version,dealt_in,starting_stack,ending_stack)
    select v_revision.id,v_revision.capacity,s.seat_index,
      coalesce((v_player_ids->>s.player_id::text)::uuid,s.player_id),s.position,s.position_version,s.dealt_in,s.starting_stack,s.ending_stack
    from jsonb_populate_recordset(null::public.hand_seats,p_evidence->'seats') s;
  if v_revision.hero_seat is not null then
    select player_id into v_hero from public.hand_seats where owner_id=v_owner and revision_id=v_revision.id and seat_index=v_revision.hero_seat;
    if v_hero is not null then
      insert into public.hero_mappings(namespace,player_id) values(v_hand.namespace,v_hero)
        on conflict(owner_id,namespace,player_id) do nothing;
    end if;
  end if;
  insert into public.hand_events(revision_id,sequence,street,kind,seat_index,forced_bet,contributed,raise_to,all_in,returned,runout,source_record_id,byte_from,byte_to)
    select v_revision.id,e.sequence,e.street,e.kind,e.seat_index,e.forced_bet,e.contributed,e.raise_to,e.all_in,e.returned,e.runout,
      case when e.source_record_id is not null then v_revision.source_record_id end,e.byte_from,e.byte_to
    from jsonb_populate_recordset(null::public.hand_events,p_evidence->'events') e order by e.sequence;
  insert into public.observed_cards(revision_id,seat_index,runout,slot,card,visibility,first_observed_sequence,source_record_id,byte_from,byte_to)
    select v_revision.id,c.seat_index,c.runout,c.slot,c.card,c.visibility,c.first_observed_sequence,
      case when c.source_record_id is not null then v_revision.source_record_id end,c.byte_from,c.byte_to
    from jsonb_populate_recordset(null::public.observed_cards,p_evidence->'cards') c;
  for v_pot in select value from jsonb_array_elements(p_evidence->'pots') loop
    insert into public.pots(id,revision_id,pot_index,gross,rake,fees,eligibility_known,attribution,derivation_version)
      select p.id,v_revision.id,p.pot_index,p.gross,p.rake,p.fees,p.eligibility_known,p.attribution,p.derivation_version
      from jsonb_populate_record(null::public.pots,v_pot->'pot') p;
    insert into public.pot_eligibility(revision_id,pot_id,seat_index)
      select v_revision.id,(v_pot->'pot'->>'id')::uuid,e.seat_index
      from jsonb_populate_recordset(null::public.pot_eligibility,v_pot->'eligibility') e;
    insert into public.pot_awards(revision_id,pot_id,seat_index,runout,amount)
      select v_revision.id,(v_pot->'pot'->>'id')::uuid,a.seat_index,a.runout,a.amount
      from jsonb_populate_recordset(null::public.pot_awards,v_pot->'awards') a;
  end loop;
  insert into public.import_diagnostics(source_record_id,revision_id,severity,code,path,message)
    select v_revision.source_record_id,v_revision.id,d.severity,d.code,d.path,d.message
    from jsonb_populate_recordset(null::public.import_diagnostics,p_evidence->'diagnostics') d;
  update public.hand_revisions set sealed=true where owner_id=v_owner and id=v_revision.id;
  update public.hands set active_revision_id=v_revision.id where owner_id=v_owner and id=v_hand.id;
  return v_hand.id;
end;
$$;

create function public.persist_hand_import_record(
  p_file uuid, p_index integer, p_source jsonb, p_evidence jsonb default null, p_players jsonb default '[]', p_tournament text default null
) returns void language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid := auth.uid();
declare v_file public.import_batch_files;
declare v_source public.source_records := jsonb_populate_record(null::public.source_records,p_source);
declare v_known public.source_records;
declare v_hand public.hands;
declare v_request public.hands := jsonb_populate_record(null::public.hands,p_evidence->'hand');
declare v_status text := v_source.status;
begin
  select * into strict v_file from public.import_batch_files where owner_id=v_owner and id=p_file for update;
  if p_index < v_file.next_record then return; end if;
  if v_file.status <> 'processing' or p_index is distinct from v_file.next_record or p_index >= v_file.record_count
    or v_source.byte_from is null or v_source.byte_to is null or v_source.byte_to > v_file.byte_size
    or v_status not in ('accepted','partial','rejected','unsupported')
    or jsonb_array_length(p_source->'diagnostics') > 1024
    or (v_status in ('accepted','partial')) is distinct from (p_evidence is not null) then
    raise exception 'Invalid record checkpoint' using errcode = '22023';
  end if;
  v_source.record_key := v_source.byte_from::text || ':' || v_source.byte_to::text;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text || '/artifact/' || v_file.artifact_id || '/' || v_source.record_key,0));
  select * into v_known from public.source_records
    where owner_id=v_owner and artifact_id=v_file.artifact_id and record_key=v_source.record_key;
  if found then
    if v_known.record_sha256 is distinct from v_source.record_sha256 then
      raise exception 'Record fingerprint changed' using errcode = '22023';
    end if;
    v_source.id := v_known.id;
    v_status := case when v_known.status in ('accepted','partial') then 'duplicate' else v_known.status end;
  else
    if p_evidence is not null then
      perform pg_advisory_xact_lock(hashtextextended(v_owner::text || '/' || v_request.namespace || '/' ||
        coalesce('native:' || v_request.native_hand_id,'key:' || v_request.idempotency_key),0));
      select * into v_hand from public.hands where owner_id=v_owner and namespace=v_request.namespace
        and ((v_request.native_hand_id is not null and native_hand_id=v_request.native_hand_id)
          or (v_request.native_hand_id is null and idempotency_key=v_request.idempotency_key));
      if found then
        v_status := case when exists(
          select 1 from public.source_records
          where owner_id=v_owner and hand_id=v_hand.id and record_sha256=v_source.record_sha256
            and status in ('accepted','partial','duplicate')
        ) then 'duplicate' else 'conflict' end;
      end if;
    end if;
    insert into public.source_records(id,artifact_id,hand_id,record_key,record_sha256,byte_from,byte_to,
      parser,parser_version,status,observed_metadata)
    values(v_source.id,v_file.artifact_id,v_hand.id,v_source.record_key,v_source.record_sha256,v_source.byte_from,v_source.byte_to,
      v_source.parser,v_source.parser_version,v_status,v_source.observed_metadata);
    if v_status in ('accepted','partial') then
      if (p_evidence->'revision'->>'source_record_id')::uuid is distinct from v_source.id
        or p_evidence->'revision'->>'origin' is distinct from 'import'
        or (v_request.native_hand_id is null and v_request.idempotency_key is distinct from 'record:' || v_source.record_sha256)
      then raise exception 'Record provenance does not match' using errcode = '23514'; end if;
      v_hand.id := public.publish_poker_revision(p_evidence,null,p_players,p_tournament);
      update public.source_records set hand_id=v_hand.id where owner_id=v_owner and id=v_source.id;
    else
      insert into public.import_diagnostics(source_record_id,severity,code,path,message)
        select v_source.id,d.severity,d.code,d.path,d.message
        from jsonb_populate_recordset(null::public.import_diagnostics,p_source->'diagnostics') d;
      if v_status='conflict' then
        insert into public.import_diagnostics(source_record_id,severity,code,path,message) values
        (v_source.id,'warning','conflicting_hand','source','The native hand ID already exists with different evidence. Its active revision was retained.');
      end if;
    end if;
  end if;
  insert into public.import_file_records(file_id,record_index,source_record_id,status) values(p_file,p_index,v_source.id,v_status);
  update public.import_batch_files set next_record=p_index+1,
    status=case when p_index+1=record_count then 'complete' else 'processing' end
    where owner_id=v_owner and id=p_file;
  perform public.refresh_hand_import(v_file.batch_id);
end;
$$;

revoke all on function public.start_hand_import(uuid,jsonb),
  public.refresh_hand_import(uuid), public.prepare_hand_import_file(uuid,integer,text,text),
  public.publish_poker_revision(jsonb,uuid,jsonb,text),
  public.persist_hand_import_record(uuid,integer,jsonb,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.start_hand_import(uuid,jsonb),
  public.refresh_hand_import(uuid), public.prepare_hand_import_file(uuid,integer,text,text),
  public.publish_poker_revision(jsonb,uuid,jsonb,text),
  public.persist_hand_import_record(uuid,integer,jsonb,jsonb,jsonb,text) to authenticated;
