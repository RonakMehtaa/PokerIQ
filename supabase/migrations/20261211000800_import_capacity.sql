create function public.poker_import_capacity(p_watermark bigint)
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and p_watermark between 100000000 and 500000000
    and pg_database_size(current_database()) < p_watermark
$$;
revoke all on function public.poker_import_capacity(bigint) from public,anon;
grant execute on function public.poker_import_capacity(bigint) to authenticated;
