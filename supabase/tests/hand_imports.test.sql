begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

insert into auth.users(id,email) values
 ('11000000-0000-4000-8000-000000000001','import-owner@example.test'),
 ('11000000-0000-4000-8000-000000000002','import-other@example.test');

create function pg_temp.manifest(raw text) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('name','fixture.txt','size',octet_length(raw),'sha256',encode(sha256(convert_to(raw,'UTF8')),'hex')))
$$;
create function pg_temp.source(raw text, source_id text) returns jsonb language sql as $$
  select jsonb_build_object('id',source_id,'record_sha256',encode(sha256(convert_to(raw,'UTF8')),'hex'),
    'byte_from',0,'byte_to',octet_length(raw),'parser','pokeriq-interchange','parser_version','1',
    'status','accepted','observed_metadata','{}'::jsonb,'diagnostics','[]'::jsonb)
$$;
create function pg_temp.evidence(source_id text, bad_seat boolean) returns jsonb language sql as $$
select jsonb_build_object(
  'hand',jsonb_build_object('id',gen_random_uuid(),'namespace','test-import','mode','cash','native_hand_id','native-1','idempotency_key','fixture:1'),
  'revision',jsonb_build_object('id',gen_random_uuid(),'status','complete','origin','import','source_record_id',source_id,
    'capacity',2,'hero_seat',1,'currency','USD','minor_scale',2),
  'seats',jsonb_build_array(jsonb_build_object('seat_index',1,'player_id','44000000-0000-4000-8000-000000000001','starting_stack','9007199254740994')),
  'events',jsonb_build_array(jsonb_build_object('sequence',0,'street','preflop','kind','call','seat_index',case when bad_seat then 2 else 1 end,'contributed','9007199254740993')),
  'cards','[]'::jsonb,'pots','[]'::jsonb,'diagnostics','[]'::jsonb)
$$;
create function pg_temp.players() returns jsonb language sql as $$
  select '[{"token":"44000000-0000-4000-8000-000000000001","source_key":"synthetic-player"}]'::jsonb
$$;

select is((select public from storage.buckets where id='hand-history-originals'),false,'Source bucket is private');

set local role authenticated;
select set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000001',true);
select lives_ok($$select public.start_hand_import('22000000-0000-4000-8000-000000000001',pg_temp.manifest('original'))$$,'Owner creates a pending batch');
select throws_ok($$
  select public.prepare_hand_import_file((select id from public.import_batch_files),1,'pokeriq-interchange');
$$,'22023',null,'A missing object cannot mark a file ready');
insert into storage.objects(bucket_id,name,metadata) values
 ('hand-history-originals',auth.uid()::text || '/' || encode(sha256(convert_to('original','UTF8')),'hex') || '.txt','{"size":8}');
select lives_ok($$select public.prepare_hand_import_file((select id from public.import_batch_files),1,'pokeriq-interchange')$$,'Owner verifies an available object');
select throws_ok($$select public.persist_hand_import_record(
 (select id from public.import_batch_files),0,
 pg_temp.source('original','33000000-0000-4000-8000-000000000001'),
 pg_temp.evidence('33000000-0000-4000-8000-000000000001',true),pg_temp.players())$$,
 '23503',null,'A bad event foreign key fails the hand transaction');
select is((select count(*) from public.hands),0::bigint,'Failed transaction does not create a logical hand');
select is((select count(*) from public.source_records),0::bigint,'Failed transaction does not create a source record');
select is((select count(*) from public.player_identities),0::bigint,'Failed transaction does not create a player');
select is((select next_record from public.import_batch_files),0,'Failed transaction leaves the checkpoint unchanged');
select lives_ok($$select public.persist_hand_import_record(
 (select id from public.import_batch_files),0,
 pg_temp.source('original','33000000-0000-4000-8000-000000000001'),
 pg_temp.evidence('33000000-0000-4000-8000-000000000001',false),pg_temp.players())$$,'Resuming a checkpoint publishes a complete hand');
select is((select contributed from public.hand_events_exact),'9007199254740993','Exact decimal text survives transactional persistence');
select is((select count(*) from public.hero_mappings),1::bigint,'Hero mapping is atomic with the hand');
select is((select accepted from public.hand_import_file_summary),1,'Published record counted as accepted');
select is(public.poker_workspace_overview('{"batch":"22000000-0000-4000-8000-000000000001"}','money')#>>'{totals,pending}',
 '1','Batch scope shows its active hand while calculation is pending');

select public.start_hand_import('22000000-0000-4000-8000-000000000002',pg_temp.manifest('different'));
insert into storage.objects(bucket_id,name,metadata) values
 ('hand-history-originals',auth.uid()::text || '/' || encode(sha256(convert_to('different','UTF8')),'hex') || '.txt','{"size":9}');
select public.prepare_hand_import_file((select id from public.import_batch_files where batch_id='22000000-0000-4000-8000-000000000002'),1,'pokeriq-interchange');
select public.persist_hand_import_record(
 (select id from public.import_batch_files where batch_id='22000000-0000-4000-8000-000000000002'),0,
 pg_temp.source('different','33000000-0000-4000-8000-000000000002'),
 pg_temp.evidence('33000000-0000-4000-8000-000000000002',false),pg_temp.players());
select is((select status from public.source_records where id='33000000-0000-4000-8000-000000000002'),'conflict','Changed evidence creates a review conflict');
select is((select source_record_id from public.hand_revisions where id=(select active_revision_id from public.hands)),
 '33000000-0000-4000-8000-000000000001'::uuid,'Conflict retains the original active revision');
select is((select code from public.import_diagnostics),'conflicting_hand','Conflict has a structured reason');
select is(public.poker_workspace_overview('{"batch":"22000000-0000-4000-8000-000000000002"}','money')#>>'{totals,observed}',
 '0','A conflict does not add the already accepted hand to the second batch');

select set_config('request.jwt.claim.sub','11000000-0000-4000-8000-000000000002',true);
select is((select count(*) from public.hand_import_file_summary),0::bigint,'Invoking owner sees none of the other owner batch summaries');
select is((select count(*) from public.source_records),0::bigint,'Invoking owner sees none of the other owner records');
select is(public.poker_workspace_overview('{"batch":"22000000-0000-4000-8000-000000000001"}','money')#>>'{totals,observed}',
 '0','Using another owner batch in the workspace exposes no hands');
select is((select count(*) from storage.objects where bucket_id='hand-history-originals'),0::bigint,'Invoking owner cannot see the other owner private objects');
select throws_ok($$insert into storage.objects(bucket_id,name,metadata) values
 ('hand-history-originals','11000000-0000-4000-8000-000000000001/' || repeat('a',64) || '.txt','{"size":9}')$$,
 '42501',null,'Cross-owner Storage upload is blocked');
select * from finish();
rollback;
