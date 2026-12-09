create view public.hand_import_file_summary with (security_invoker=true) as
select f.*,
  coalesce(t.accepted,0)::integer as accepted,
  coalesce(t.partial,0)::integer as partial,
  coalesce(t.duplicate,0)::integer as duplicate,
  coalesce(t.conflict,0)::integer as conflict,
  coalesce(t.rejected,0)::integer as rejected,
  coalesce(t.unsupported,0)::integer as unsupported
from public.import_batch_files f
left join lateral (
  select count(*) filter (where status='accepted') as accepted,
    count(*) filter (where status='partial') as partial,
    count(*) filter (where status='duplicate') as duplicate,
    count(*) filter (where status='conflict') as conflict,
    count(*) filter (where status='rejected') as rejected,
    count(*) filter (where status='unsupported') as unsupported
  from public.import_file_records r where (r.owner_id,r.file_id)=(f.owner_id,f.id)
) t on true;
revoke all on public.hand_import_file_summary from public,anon,authenticated;
grant select on public.hand_import_file_summary to authenticated;
