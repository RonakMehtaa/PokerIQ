begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users(id,email) values
 ('21200000-0000-4000-8000-000000000001','import-recovery-one@example.test'),
 ('21200000-0000-4000-8000-000000000002','import-recovery-two@example.test');
insert into public.import_batches(id,owner_id,namespace,idempotency_key,requested_parser_version,status)
values ('21200000-0000-4000-8000-000000000003','21200000-0000-4000-8000-000000000001',
  'hand-history','synthetic-old-batch','1.0.0','complete');

set local role authenticated;
select set_config('request.jwt.claim.sub','21200000-0000-4000-8000-000000000002',true);
select throws_ok($$select public.retry_import_evidence('21200000-0000-4000-8000-000000000003')$$,
  '42501',null,'Another owner cannot restart import calculations');
select throws_ok($$select public.group_imported_hands('21200000-0000-4000-8000-000000000003')$$,
  '42501',null,'Another owner cannot group imported hands');
select throws_ok($$select public.apply_import_record_recovery('21200000-0000-4000-8000-000000000004',null,'{}',null,'[]',null)$$,
  '42501',null,'Recovery refuses source records outside owner scope');
select is(
  (public.import_first_results('21200000-0000-4000-8000-000000000003','core-nlhe-1','advanced-nlhe-1')->>'hands')::int,
  0,'Unowned first results reveal no hands'
);

select set_config('request.jwt.claim.sub','21200000-0000-4000-8000-000000000001',true);
select is((select checkpoint from public.import_batches where id='21200000-0000-4000-8000-000000000003'),
  null,'Legacy batch starts without a checkpoint');
select lives_ok($$select public.retry_import_evidence('21200000-0000-4000-8000-000000000003')$$,
  'The owning user can resume a terminal legacy batch');
select is((select checkpoint from public.import_batches where id='21200000-0000-4000-8000-000000000003'),
  'core','The first checkpoint starts at core');
select is((select count(*)::int from public.group_imported_hands('21200000-0000-4000-8000-000000000003')),
  0,'An import with no dated hands creates no sessions');

select * from finish();
rollback;
