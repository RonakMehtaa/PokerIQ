-- A user may explicitly retry previously failed evidence. Limit the elevated
-- operation to failed current-version runs for that owner's selected import.
create function public.retry_import_evidence(p_batch uuid)
returns void language plpgsql security definer set search_path='' as $$
declare who uuid := auth.uid();
declare stage text;
begin
  select checkpoint into stage from public.import_batches
    where owner_id=who and id=p_batch and namespace='hand-history'
      and status in ('complete','complete_with_issues','failed') for update;
  if not found then raise insufficient_privilege; end if;
  if stage is not null and stage<>'ready' then return; end if;
  delete from public.metric_revision_runs r using public.calculation_versions v,public.import_active_hands(p_batch) a
    where r.owner_id=who and a.owner_id=who and (r.owner_id,r.revision_id)=(a.owner_id,a.revision_id)
      and (r.owner_id,r.calculation_version_id)=(v.owner_id,v.id) and r.status='failed'
      and v.calculation_key='core_statistics' and v.version in ('core-nlhe-1','advanced-nlhe-1');
  delete from public.all_in_runs r using public.import_active_hands(p_batch) a
    where r.owner_id=who and a.owner_id=who and (r.owner_id,r.revision_id)=(a.owner_id,a.revision_id)
      and r.status='failed' and r.engine='nlhe-equity-1' and r.definition='all-in-nlhe-1';
  update public.import_batches set checkpoint='core' where owner_id=who and id=p_batch;
end;
$$;
revoke all on function public.retry_import_evidence(uuid) from public,anon;
grant execute on function public.retry_import_evidence(uuid) to authenticated;
