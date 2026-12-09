begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, email)
values
  ('00000000-0000-4000-8000-000000000001', 'profile-one@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'profile-two@example.test');

select is(
  (select count(*) from public.profiles where id in (
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000002'
  )),
  2::bigint,
  'Auth inserts create one profile for each account'
);

set local role anon;
select throws_ok('select id from public.profiles', '42501', 'permission denied for table profiles', 'Anonymous users cannot read profiles');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
select results_eq(
  'select id::text from public.profiles',
  array['00000000-0000-4000-8000-000000000001'],
  'The first user sees only their profile'
);
select throws_ok(
  'update public.profiles set created_at = now()',
  '42501',
  'permission denied for table profiles',
  'Authenticated users cannot update profile fields directly'
);
select throws_ok(
  $$insert into public.profiles (id) values ('00000000-0000-4000-8000-000000000003')$$,
  '42501',
  'permission denied for table profiles',
  'Authenticated users cannot create profile rows directly'
);

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
select results_eq(
  'select id::text from public.profiles',
  array['00000000-0000-4000-8000-000000000002'],
  'The second user sees only their profile'
);
reset role;

delete from auth.users where id = '00000000-0000-4000-8000-000000000001';
select is(
  (select count(*) from public.profiles where id = '00000000-0000-4000-8000-000000000001'),
  0::bigint,
  'Deleting an Auth user deletes their profile'
);

select * from finish();
rollback;
