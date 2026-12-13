-- Keep progress reads constant-time as files accumulate thousands of source links.
alter table public.import_batch_files add column status_counts jsonb not null default '{}'::jsonb;
update public.import_batch_files f set status_counts=t.tallies from (
  select owner_id,file_id,jsonb_object_agg(status,quantity) tallies
  from (select owner_id,file_id,status,count(*) quantity from public.import_file_records group by 1,2,3) counts
  group by 1,2
) t where (t.owner_id,t.file_id)=(f.owner_id,f.id);

create function poker_private.count_import_records()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.import_batch_files f set status_counts=coalesce(f.status_counts,'{}'::jsonb)||c.delta
  from (
    select t.owner_id,t.file_id,jsonb_object_agg(t.status,t.quantity + coalesce((p.status_counts->>t.status)::integer,0)) delta
    from (select owner_id,file_id,status,count(*) quantity from new_records group by 1,2,3) t
    join public.import_batch_files p on p.owner_id=t.owner_id and p.id=t.file_id
    group by t.owner_id,t.file_id
  ) c where (c.owner_id,c.file_id)=(f.owner_id,f.id);
  return null;
end;
$$;
create trigger count_import_records after insert on public.import_file_records referencing new table as new_records
  for each statement execute function poker_private.count_import_records();

create or replace view public.hand_import_file_summary with (security_invoker=true) as
select f.id,f.owner_id,f.batch_id,f.file_index,f.file_name,f.byte_size,f.content_sha256,
  f.artifact_id,f.status,f.source_format,f.file_issue,f.duplicate_file,f.record_count,f.next_record,
  coalesce((f.status_counts->>'accepted')::integer,0) as accepted,
  coalesce((f.status_counts->>'partial')::integer,0) as partial,
  coalesce((f.status_counts->>'duplicate')::integer,0) as duplicate,
  coalesce((f.status_counts->>'conflict')::integer,0) as conflict,
  coalesce((f.status_counts->>'rejected')::integer,0) as rejected,
  coalesce((f.status_counts->>'unsupported')::integer,0) as unsupported
from public.import_batch_files f;

create function public.reuse_import_records(p_file uuid)
returns integer language plpgsql security invoker set search_path='' as $$
declare v_file public.import_batch_files;
declare total integer;
begin
  select * into strict v_file from public.import_batch_files
    where owner_id=auth.uid() and id=p_file for update;
  if v_file.status<>'processing' or not v_file.duplicate_file or v_file.record_offsets is null then return 0; end if;
  with reuse_window as materialized (
    select i-1 as idx,s.id,case when s.hand_id is null and s.status in ('accepted','partial','duplicate','conflict') then null
        when s.status in ('accepted','partial') then 'duplicate' else s.status end status
    from generate_series(v_file.next_record+1,least(v_file.record_count,v_file.next_record+500)) i
    left join public.source_records s on s.owner_id=v_file.owner_id and s.artifact_id=v_file.artifact_id and
      s.record_key=v_file.record_offsets[i]::text||':'||v_file.record_offsets[i+1]::text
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
revoke all on function public.reuse_import_records(uuid) from public,anon;
grant execute on function public.reuse_import_records(uuid) to authenticated;
