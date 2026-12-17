-- Identical bytes are only a fast-path duplicate when they link to a current hand.
create or replace function public.reuse_import_records(p_file uuid)
returns integer language plpgsql security invoker set search_path='' as $$
declare v_file public.import_batch_files;
declare total integer;
begin
  select * into strict v_file from public.import_batch_files
    where owner_id=auth.uid() and id=p_file for update;
  if v_file.status<>'processing' or not v_file.duplicate_file or v_file.record_offsets is null then return 0; end if;
  with reuse_window as materialized (
    select i-1 as idx,s.id,case when h.active_revision_id is null then null
        when s.status='conflict' then 'conflict' else 'duplicate' end status
    from generate_series(v_file.next_record+1,least(v_file.record_count,v_file.next_record+500)) i
    left join public.source_records s on s.owner_id=v_file.owner_id and s.artifact_id=v_file.artifact_id and
      s.record_key=v_file.record_offsets[i]::text||':'||v_file.record_offsets[i+1]::text
    left join public.hands h on (h.owner_id,h.id)=(s.owner_id,s.hand_id)
  ), insertion as (
    insert into public.import_file_records(file_id,record_index,source_record_id,status)
    select p_file,idx,id,status from reuse_window where idx<coalesce((select min(idx) from reuse_window where status is null),v_file.record_count)
    returning 1
  ) select count(*) into total from insertion;
  if total>0 then
    update public.import_batch_files set next_record=next_record+total,
      status=case when next_record+total=record_count then 'complete' else 'processing' end
      where owner_id=auth.uid() and id=p_file;
    perform public.refresh_hand_import(v_file.batch_id);
  end if;
  return total;
end;
$$;

create or replace function public.persist_hand_import_record(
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
  if v_known.id is not null and v_known.record_sha256 is distinct from v_source.record_sha256 then
    raise exception 'Record fingerprint changed' using errcode = '22023';
  end if;

  if v_known.hand_id is not null and exists (
    select 1 from public.hands where owner_id=v_owner and id=v_known.hand_id
      and active_revision_id is not null
  ) then
    v_source.id := v_known.id;
    v_status := case when v_known.status='conflict' then 'conflict' else 'duplicate' end;
  elsif v_known.id is not null and p_evidence is null and
    (v_known.status,v_known.parser,v_known.parser_version)
      is not distinct from (v_source.status,v_source.parser,v_source.parser_version) then
    v_source.id := v_known.id;
  else
    if p_evidence is not null then
      perform pg_advisory_xact_lock(hashtextextended(v_owner::text || '/' || v_request.namespace || '/' ||
        coalesce('native:' || v_request.native_hand_id,'key:' || v_request.idempotency_key),0));
      select * into v_hand from public.hands where owner_id=v_owner and namespace=v_request.namespace
        and ((v_request.native_hand_id is not null and native_hand_id=v_request.native_hand_id)
          or (v_request.native_hand_id is null and idempotency_key=v_request.idempotency_key));
      if found then
        v_status := case when v_hand.active_revision_id is not null and exists(
          select 1 from public.source_records
          where owner_id=v_owner and hand_id=v_hand.id and record_sha256=v_source.record_sha256
            and status in ('accepted','partial','duplicate')
        ) then 'duplicate' else 'conflict' end;
      end if;
    end if;
    -- Keep the original parser attempt and its diagnostics. A fresh upload may
    -- publish the same bytes again when the prior logical hand has been deleted.
    if v_known.id is not null then
      v_source.record_key := 'reimport:' || p_file || ':' || v_source.record_key;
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
    if v_known.id is not null and v_known.status<>'conflict'
      and v_status in ('accepted','partial','duplicate') then
      update public.source_records set hand_id=v_hand.id
        where owner_id=v_owner and id=v_known.id;
    end if;
  end if;
  insert into public.import_file_records(file_id,record_index,source_record_id,status) values(p_file,p_index,v_source.id,v_status);
  update public.import_batch_files set next_record=p_index+1,
    status=case when p_index+1=record_count then 'complete' else 'processing' end
    where owner_id=v_owner and id=p_file;
  perform public.refresh_hand_import(v_file.batch_id);
end;
$$;
