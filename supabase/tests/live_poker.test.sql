begin;
create extension if not exists pgtap with schema extensions;
select plan(14);
insert into auth.users(id,email) values
('91000000-0000-4000-8000-000000000001','live-owner@example.test'),
('91000000-0000-4000-8000-000000000002','live-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
select lives_ok($$select public.start_live_session('92000000-0000-4000-8000-000000000001','cash','{"venue":"Sample","currency":"CAD","scale":2}')$$,'Starts a live cash session');
select lives_ok($$select public.start_live_session('92000000-0000-4000-8000-000000000001','cash','{"venue":"Sample","currency":"CAD","scale":2}')$$,'Starting twice with one request is safe');
select throws_ok($$select public.start_live_session('92000000-0000-4000-8000-000000000002','cash','{"venue":"Duplicate","currency":"CAD","scale":2}')$$,'23505',null,'One active session per user');
create function pg_temp.live_evidence(revision uuid) returns jsonb language sql as $$
select jsonb_build_object('hand','{"id":"93000000-0000-4000-8000-000000000001","namespace":"live-logger","idempotency_key":"live:first","mode":"cash"}'::jsonb,
  'revision',jsonb_build_object('id',revision,'status','partial','origin','manual','capacity',6,'currency','CAD','minor_scale',2,
    'big_blind','9007199254740993'),'seats','[]'::jsonb,'events','[]'::jsonb,'cards','[]'::jsonb,'pots','[]'::jsonb,'diagnostics','[]'::jsonb)
$$;
select lives_ok($$select public.save_live_hand('92000000-0000-4000-8000-000000000001',0,
 '94000000-0000-4000-8000-000000000001',null,pg_temp.live_evidence('95000000-0000-4000-8000-000000000001'),'{"coverage":"selective_live_hand"}')$$,'Saves a partial manual hand');
select lives_ok($$select public.save_live_hand('92000000-0000-4000-8000-000000000001',0,
 '94000000-0000-4000-8000-000000000001',null,pg_temp.live_evidence('95000000-0000-4000-8000-000000000003'),'{"coverage":"selective_live_hand"}')$$,'Identical save request never creates another hand or revision');
select is((select count(*) from public.hand_revisions),1::bigint,'Only one initial revision');
select is((select big_blind from public.hand_revisions_exact),'9007199254740993','Exact chip or currency amount survives');
select lives_ok($$select public.save_live_hand('92000000-0000-4000-8000-000000000001',0,
 '94000000-0000-4000-8000-000000000002','95000000-0000-4000-8000-000000000001',
 pg_temp.live_evidence('95000000-0000-4000-8000-000000000002'),'{"coverage":"partial_live_note"}')$$,'Editing adds an immutable revision');
select is((select count(*) from public.hand_revisions where sealed),2::bigint,'Both revisions are sealed');
select is((select revision_id from public.live_recent_hands),'95000000-0000-4000-8000-000000000002'::uuid,'Only the active edit appears in recent hands');
select is((select count(*) from public.session_hand_memberships),1::bigint,'A single session membership spans revisions');
select set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
select is((select count(*) from public.live_session_details),0::bigint,'Other accounts cannot see private session settings');
select is((select count(*) from public.live_recent_hands),0::bigint,'Other accounts cannot see recorded hands');
select throws_ok($$select public.update_live_session('92000000-0000-4000-8000-000000000001',0,gen_random_uuid(),'{}',true)$$,'P0002',null,'Other accounts cannot end the session');
select * from finish();
rollback;
