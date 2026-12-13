
-- Foreground import processing checkpoints. Existing batches remain resumable.
alter table public.source_artifacts drop constraint source_artifact_backing;
alter table public.source_artifacts add constraint source_artifact_backing check (
  (archive_metadata_only and original_bytes is null and storage_path is null and byte_size is null)
  or (not archive_metadata_only and (
    (storage_path is null and original_bytes is not null and byte_size is null) or
    (original_bytes is null and storage_path is not null
     and storage_path = owner_id::text || '/' || content_sha256 || '.txt'
     and byte_size is not null and byte_size between 1 and 12582912)))
);
update storage.buckets set file_size_limit=12582912 where id='hand-history-originals';

alter table public.import_batch_files
  drop constraint import_batch_files_file_index_check,
  drop constraint import_batch_files_byte_size_check,
  drop constraint import_batch_files_record_count_check,
  add check (file_index between 0 and 19),
  add check (byte_size between 1 and 12582912),
  add check (record_count between 0 and 50000),
  add column record_offsets integer[];
grant update(record_offsets) on public.import_batch_files to authenticated;
alter table public.import_file_records drop constraint import_file_records_record_index_check,
  add check (record_index between 0 and 49999);

create index source_record_hand_fingerprint on public.source_records(owner_id,hand_id,record_sha256)
  where status in ('accepted','partial','duplicate');
create or replace function public.start_hand_import(p_id uuid, p_files jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_owner uuid := auth.uid();
begin
  if v_owner is null then raise insufficient_privilege; end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) not between 1 and 20 then
    raise exception 'Invalid file manifest' using errcode = '22023';
  end if;
  if (select sum((item->>'size')::bigint) from jsonb_array_elements(p_files) item) > 104857600
    then raise exception 'Batch byte limit exceeded' using errcode='22023'; end if;
  insert into public.import_batches(id,namespace,idempotency_key,requested_parser_version,checkpoint)
    values(p_id,'hand-history',p_id::text,'m11','core') on conflict (id) do nothing;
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

create or replace function public.prepare_hand_import_file(p_file uuid, p_count integer, p_format text, p_issue text default null)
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
    if p_count is null or p_count not between 1 and 50000 then raise exception 'Invalid record count' using errcode = '22023'; end if;
    perform 1 from public.import_batches where owner_id=v_owner and id=v_file.batch_id for update;
    if p_count + (select coalesce(sum(record_count),0) from public.import_batch_files
                   where owner_id=v_owner and batch_id=v_file.batch_id) > 100000 then
      raise exception 'Batch hand limit exceeded' using errcode='54000';
    end if;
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


create function public.prepare_indexed_hand_import(p_file uuid,p_offsets integer[],p_format text,p_issue text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare v_file public.import_batch_files;
begin
  select * into strict v_file from public.import_batch_files
    where owner_id=auth.uid() and id=p_file for update;
  if v_file.status <> 'pending' then return; end if;
  if p_issue is null and (
    cardinality(p_offsets) not between 2 and 50001 or
    p_offsets[1] < 0 or p_offsets[cardinality(p_offsets)] is distinct from v_file.byte_size or
    exists (select 1 from generate_subscripts(p_offsets,1) n
            where n > 1 and (p_offsets[n] is null or p_offsets[n] <= p_offsets[n-1]))
  ) then raise exception 'Invalid import offsets' using errcode='22023'; end if;
  perform public.prepare_hand_import_file(p_file,cardinality(p_offsets)-1,p_format,p_issue);
  if p_issue is null then
    update public.import_batch_files set record_offsets=p_offsets where owner_id=auth.uid() and id=p_file;
  end if;
end;
$$;

create function public.persist_hand_import_window(p_file uuid,p_start integer,p_rows jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare v_index integer := p_start;
declare v_item jsonb;
declare v_source jsonb;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 12 then
    raise exception 'Invalid import window' using errcode='22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_rows) loop
    v_source := v_item->'source';
    begin
      perform public.persist_hand_import_record(p_file,v_index,v_source,v_item->'evidence',
        coalesce(v_item->'players','[]'::jsonb),v_item->>'tournament');
    exception when data_exception or integrity_constraint_violation then
      v_source := v_source || jsonb_build_object('status','rejected','diagnostics',
        (v_source->'diagnostics') || jsonb_build_array(jsonb_build_object(
          'severity','error','code','persistence_rejected','path','source',
          'message','The hand could not be stored as canonical evidence.')));
      perform public.persist_hand_import_record(p_file,v_index,v_source);
    end;
    v_index := v_index+1;
  end loop;
end;
$$;

revoke all on function public.prepare_indexed_hand_import(uuid,integer[],text,text),
  public.persist_hand_import_window(uuid,integer,jsonb) from public,anon;
grant execute on function public.prepare_indexed_hand_import(uuid,integer[],text,text),
  public.persist_hand_import_window(uuid,integer,jsonb) to authenticated;

create function public.hand_import_offsets(p_file uuid,p_start integer)
returns integer[] language sql stable security invoker set search_path='' as $$
  select coalesce(record_offsets[(p_start+1):(p_start+13)],'{}'::integer[])
  from public.import_batch_files where owner_id=auth.uid() and id=p_file and p_start>=0;
$$;
revoke all on function public.hand_import_offsets(uuid,integer) from public,anon;
grant execute on function public.hand_import_offsets(uuid,integer) to authenticated;
