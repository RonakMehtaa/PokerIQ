create function public.poker_abandoned_originals()
returns text[] language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(name),'{}'::text[]) from (
    select o.name from storage.objects o where o.bucket_id='hand-history-originals'
      and o.name like auth.uid()::text||'/%' and o.created_at<now()-interval '7 days'
      and not exists(select 1 from public.source_artifacts a where a.owner_id=auth.uid() and a.storage_path=o.name)
      and not exists(select 1 from public.import_batch_files f join public.import_batches b
        on (b.owner_id,b.id)=(f.owner_id,f.batch_id) where f.owner_id=auth.uid() and f.status='pending'
        and b.created_at>=now()-interval '7 days' and o.name=auth.uid()::text||'/'||f.content_sha256||'.txt')
    order by o.created_at limit 10
  ) abandoned
$$;
revoke all on function public.poker_abandoned_originals() from public,anon;
grant execute on function public.poker_abandoned_originals() to authenticated;

create or replace function public.original_cleanup_allowed(p_path text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from poker_private.data_cleanup_objects q
    where q.owner_id=auth.uid() and q.bucket='hand-history-originals' and q.path=p_path)
    or p_path=any(public.poker_abandoned_originals())
$$;
