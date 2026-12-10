begin;
create extension if not exists pgtap with schema extensions;
select plan(15);
insert into auth.users(id,email) values
('80000000-0000-4000-8000-000000000001','library-owner@example.test'),
('80000000-0000-4000-8000-000000000002','library-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
select public.start_live_session('82000000-0000-4000-8000-000000000001','cash','{"venue":"Sample","currency":"CAD","scale":2}');
create function pg_temp.library_evidence(revision uuid) returns jsonb language sql as $$
select jsonb_build_object(
 'hand','{"id":"83000000-0000-4000-8000-000000000001","namespace":"manual","idempotency_key":"builder:sample","mode":"cash"}'::jsonb,
 'revision',jsonb_build_object('id',revision,'status','partial','origin','manual','capacity',6,'hero_seat',1,'currency','CAD','minor_scale',2,
   'small_blind','100','big_blind','9007199254740993'),
 'seats','[{"seat_index":1,"player_id":"86000000-0000-4000-8000-000000000001","dealt_in":true,"position":"BTN"}]'::jsonb,
 'cards','[{"seat_index":1,"slot":1,"card":"As","visibility":"known"},{"seat_index":1,"slot":2,"card":"Ks","visibility":"known"}]'::jsonb,
 'events','[]'::jsonb,'pots','[]'::jsonb,'diagnostics','[]'::jsonb)
$$;
create function pg_temp.library_players() returns jsonb language sql as $$
select '[{"token":"86000000-0000-4000-8000-000000000001","source_key":"known-hero","alias":"Synthetic Hero"}]'::jsonb $$;
select lives_ok($$select public.publish_poker_revision(pg_temp.library_evidence('85000000-0000-4000-8000-000000000001'),null,pg_temp.library_players())$$,'Manual hand enters the library');
select is((select starting_hand from public.hand_library),'AK','Starting ranks are ordered');
select is((select card_shape from public.hand_library),'suited','Pocket shape is exact');
select is((select big from public.hand_library),'9007199254740993','Library never rounds large monetary amounts');
select lives_ok($$select public.set_hand_library_note('83000000-0000-4000-8000-000000000001','Test notes',array['Review later'])$$,'Owner can save notes and tags');
select is((select note from public.hand_library where tags @> array['Review later']),'Test notes','Review filter exposes editable notes');
select lives_ok($$select public.set_hand_library_session('83000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001')$$,'Compatible owner and explicitly mapped hero can assign across sources');
select is((select session_name from public.hand_library),'Sample','The library shows the session');
select throws_ok($$select public.publish_poker_revision(pg_temp.library_evidence('85000000-0000-4000-8000-000000000002'),null,pg_temp.library_players())$$,'40001',null,'Stale revision cannot overwrite evidence');
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000002',true);
select is((select count(*) from public.hand_library),0::bigint,'Other accounts cannot see library data');
select throws_ok($$select public.set_hand_library_note('83000000-0000-4000-8000-000000000001','Foreign note',array[]::text[])$$,'42501',null,'Other accounts cannot write notes');
select throws_ok($$select public.delete_hand_library_hand('83000000-0000-4000-8000-000000000001','85000000-0000-4000-8000-000000000001')$$,
 '40001',null,'A different account cannot delete this hand or its revisions');
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
select lives_ok($$select public.delete_hand_library_hand('83000000-0000-4000-8000-000000000001','85000000-0000-4000-8000-000000000001')$$,'Deletion cascades through the revision graph');
select is((select count(*) from public.hand_library),0::bigint,'Deleted hands leave the library');
select is((select settings->>'currency' from public.live_session_details where session_id='82000000-0000-4000-8000-000000000001'),
 'CAD','Deleting a hand leaves its session financial settings intact');
select * from finish();
rollback;
