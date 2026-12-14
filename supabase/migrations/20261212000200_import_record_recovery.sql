create function public.apply_import_record_recovery(
  p_source_id uuid,p_expected uuid,p_source jsonb,p_evidence jsonb,p_players jsonb,p_tournament text
) returns text language plpgsql security invoker set search_path='' as $$
declare who uuid := auth.uid();
declare prior public.source_records;
declare candidate public.source_records := jsonb_populate_record(null::public.source_records,p_source);
declare current_revision public.hand_revisions;
declare stable_hand uuid;
declare recovery_key text;
begin
  select * into prior from public.source_records
    where owner_id=who and id=p_source_id for update;
  if not found then raise insufficient_privilege; end if;
  if prior.record_sha256 is distinct from candidate.record_sha256
    or prior.byte_from is distinct from candidate.byte_from
    or prior.byte_to is distinct from candidate.byte_to
    or candidate.parser is distinct from prior.parser
    or candidate.parser_version is null or candidate.parser_version=prior.parser_version
    or candidate.parser_version !~ '^[0-9]+\.[0-9]+\.[0-9]+$'
    or candidate.status not in ('accepted','partial')
    or p_evidence is null
    or (p_evidence->'revision'->>'source_record_id')::uuid is distinct from candidate.id
    or p_evidence->'revision'->>'origin' is distinct from 'import'
  then raise exception 'Recovery evidence does not match the original record' using errcode='22023'; end if;
  recovery_key := 'reparse:'||candidate.parser_version||':'||prior.record_key;
  if exists(select 1 from public.source_records where owner_id=who and artifact_id=prior.artifact_id and record_key=recovery_key)
  then return 'already_applied'; end if;
  if prior.status='partial' and candidate.status='accepted' and prior.hand_id is not null then
    select r.* into current_revision from public.hands h
      join public.hand_revisions r on (r.owner_id,r.id)=(h.owner_id,h.active_revision_id)
      where (h.owner_id,h.id)=(who,prior.hand_id);
    if current_revision.id is null or current_revision.id is distinct from p_expected
      or current_revision.origin<>'import' or current_revision.source_record_id is distinct from prior.id
      or (p_evidence->'hand'->>'id')::uuid is distinct from prior.hand_id
    then return 'conflict'; end if;
  elsif prior.status='rejected' and prior.hand_id is null and p_expected is null then
    null;
  else
    return 'conflict';
  end if;
  insert into public.source_records(id,artifact_id,hand_id,record_key,record_sha256,byte_from,byte_to,
    parser,parser_version,status,observed_metadata)
  values(candidate.id,prior.artifact_id,prior.hand_id,recovery_key,prior.record_sha256,prior.byte_from,prior.byte_to,
    candidate.parser,candidate.parser_version,candidate.status,candidate.observed_metadata);
  stable_hand := public.publish_poker_revision(p_evidence,p_expected,p_players,p_tournament);
  update public.source_records set hand_id=stable_hand
    where owner_id=who and id in (prior.id,candidate.id);
  update public.import_batches b set checkpoint='core'
    where b.owner_id=who and b.namespace='hand-history' and b.status in ('complete','complete_with_issues','failed')
      and exists(select 1 from public.import_batch_files f join public.import_file_records l
        on (l.owner_id,l.file_id)=(f.owner_id,f.id)
        where (f.owner_id,f.batch_id)=(b.owner_id,b.id) and l.source_record_id=prior.id);
  return 'applied';
exception when serialization_failure then
  return 'conflict';
end;
$$;
revoke all on function public.apply_import_record_recovery(uuid,uuid,jsonb,jsonb,jsonb,text) from public,anon;
grant execute on function public.apply_import_record_recovery(uuid,uuid,jsonb,jsonb,jsonb,text) to authenticated;
