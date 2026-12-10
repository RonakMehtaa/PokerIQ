begin;
create extension if not exists pgtap with schema extensions;
select plan(16);
insert into auth.users(id,email) values
 ('97100000-0000-4000-8000-000000000001','study-owner@example.test'),
 ('97100000-0000-4000-8000-000000000002','study-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','97100000-0000-4000-8000-000000000001',true);
select public.start_live_session('97200000-0000-4000-8000-000000000001','cash','{"venue":"Study test","currency":"CAD","scale":2}');
create function pg_temp.publication(p_rev uuid) returns jsonb language sql as $$
select jsonb_build_object(
  'hand','{"id":"97300000-0000-4000-8000-000000000001","namespace":"live-logger","idempotency_key":"live:study","mode":"cash"}'::jsonb,
  'revision',jsonb_build_object('id',p_rev,'status','partial','origin','manual','capacity',6,'currency','CAD','minor_scale',2),
  'seats','[]'::jsonb,'events','[]'::jsonb,'cards','[]'::jsonb,'pots','[]'::jsonb,'diagnostics','[]'::jsonb)
$$;
select public.save_live_hand('97200000-0000-4000-8000-000000000001',0,
 '97400000-0000-4000-8000-000000000001',null,pg_temp.publication('97500000-0000-4000-8000-000000000001'),'{"coverage":"selective_live_hand"}');
select is((select count(*) from public.replay_library),0::bigint,'Active live observations are excluded');
select throws_ok($$select public.set_study_review('97300000-0000-4000-8000-000000000001','97500000-0000-4000-8000-000000000001',true)$$,'42501',null,'Cannot review an active live hand through the database');
select public.update_live_session('97200000-0000-4000-8000-000000000001',0,gen_random_uuid(),'{"venue":"Study test","currency":"CAD","scale":2}',true);
select is((select count(*) from public.replay_library),1::bigint,'Finished live observations enter review');
select lives_ok($$select public.set_study_review('97300000-0000-4000-8000-000000000001','97500000-0000-4000-8000-000000000001',true)$$,'Review state is saved');
select lives_ok($$select public.set_study_review('97300000-0000-4000-8000-000000000001','97500000-0000-4000-8000-000000000001',true)$$,'Review is idempotent');
select is((select count(*) from public.replay_library where reviewed_at is not null),1::bigint,'Reviewed state appears in the filtered library');
select lives_ok($$select public.set_study_observation('97300000-0000-4000-8000-000000000001','97500000-0000-4000-8000-000000000001','preflop',null,'Think about this street')$$,'Street observation saves');
select lives_ok($$select public.set_study_observation('97300000-0000-4000-8000-000000000001','97500000-0000-4000-8000-000000000001','preflop',null,'Edited observation')$$,'Editing an observation keeps one revision and point identity');
select is((select body from public.hand_study_notes),'Edited observation','Earlier content is replaced for the same selection');
select throws_ok($$select public.set_study_observation('97300000-0000-4000-8000-000000000001','97500000-0000-4000-8000-000000000001',null,12,'Invented action')$$,'23503',null,'Action attachment requires an actual event of the same revision');
select is(jsonb_array_length(public.archive_snapshot(false)->'hand_study_notes'),1,'Backup includes study observations');
select is(jsonb_array_length(public.archive_snapshot(false)->'hand_study_reviews'),1,'Backup includes revision review status');
select set_config('request.jwt.claim.sub','97100000-0000-4000-8000-000000000002',true);
select is((select count(*) from public.replay_library),0::bigint,'Other accounts cannot open the replay hand');
select is((select count(*) from public.hand_study_notes),0::bigint,'Other accounts cannot read notes');
select throws_ok($$select public.set_study_review('97300000-0000-4000-8000-000000000001','97500000-0000-4000-8000-000000000001',true)$$,'42501',null,'Other accounts cannot modify review progress');
select set_config('request.jwt.claim.sub','97100000-0000-4000-8000-000000000001',true);
select public.delete_hand_library_hand('97300000-0000-4000-8000-000000000001','97500000-0000-4000-8000-000000000001');
select is((select count(*) from public.replay_library)+(select count(*) from public.hand_study_notes)+(select count(*) from public.hand_study_reviews),0::bigint,'Deleted hands leave the queue and cascade notes and status');
select * from finish();
rollback;
