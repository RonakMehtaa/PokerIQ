begin;
create extension if not exists pgtap with schema extensions;
select plan(7);
select is((select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity),0::bigint,
 'Every public base table enables RLS');
select is((select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='v'
  and not coalesce(reloptions @> array['security_invoker=true'],false)),0::bigint,'Public views use invoker privileges');
select is((select count(*) from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v')
  and has_table_privilege('anon',oid,'SELECT')),0::bigint,'Anonymous clients cannot select any public tables or views');
select is((select count(*) from pg_proc where pronamespace='public'::regnamespace and prosecdef and has_function_privilege('anon',oid,'EXECUTE')),
  0::bigint,'Anonymous clients cannot execute security-definer functions');
select is((select count(*) from pg_proc where pronamespace='public'::regnamespace and prosecdef
  and not coalesce(proconfig @> array['search_path=""'],false)),0::bigint,'Privileged functions pin the search path');
select is((select count(*) from storage.buckets where id in ('hand-history-originals','pokeriq-archives')
  and not public and file_size_limit is not null),2::bigint,'Both object buckets are private and size-limited');
select is((select count(*) from storage.buckets where public),0::bigint,'No publicly readable storage bucket exists');
select * from finish();
rollback;
