begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

insert into auth.users(id,email) values
 ('10000000-0000-4000-8000-000000000001','poker-one@example.test'),
 ('10000000-0000-4000-8000-000000000002','poker-two@example.test');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
insert into public.player_identities(id,namespace,source_key) values
 ('20000000-0000-4000-8000-000000000001','live','hero'),
 ('20000000-0000-4000-8000-000000000002','synthetic','hero');
insert into public.hero_mappings(namespace,player_id)
values ('live','20000000-0000-4000-8000-000000000001');
insert into public.sessions(id,namespace,hero_player_id,mode,currency,minor_scale)
values ('60000000-0000-4000-8000-000000000001','live','20000000-0000-4000-8000-000000000001','cash','CAD',2);
insert into public.source_artifacts(id,content_sha256,original_bytes)
values ('50000000-0000-4000-8000-000000000001',encode(sha256(convert_to('synthetic','UTF8')),'hex'),convert_to('synthetic','UTF8'));
insert into public.hands(id,namespace,native_hand_id,idempotency_key,mode) values
 ('30000000-0000-4000-8000-000000000001','live','test-1','first','cash'),
 ('30000000-0000-4000-8000-000000000002','live','test-2','second','cash');

select is((select count(*) from public.player_identities),2::bigint,'Same source key can identify separate players in different namespaces');
select throws_ok(
 $$update public.player_identities set namespace='other' where id='20000000-0000-4000-8000-000000000002'$$,
 '42501',null,'Historical player identities cannot move to another source namespace');
select is((select owner_id from public.hands limit 1),'10000000-0000-4000-8000-000000000001'::uuid,'Ownership defaults to the authenticated user');
select throws_ok(
 $$insert into public.hands(namespace,native_hand_id,idempotency_key,mode) values ('live','test-1','retry','cash')$$,
 '23505',null,'Same trusted native hand ID cannot create two logical hands');
select throws_ok(
 $$insert into public.hands(namespace,idempotency_key,mode) values ('live','first','cash')$$,
 '23505',null,'The per-source idempotency key rejects a duplicate');
select throws_ok(
 $$insert into public.source_artifacts(content_sha256,original_bytes) values (repeat('0',64),convert_to('invalid','UTF8'))$$,
 '23514',null,'Raw content must match its declared digest');

insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,currency,minor_scale)
values ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','live','cash',1,'partial','manual',6,'CAD',2);
insert into public.hand_seats(revision_id,capacity,seat_index,player_id)
values ('40000000-0000-4000-8000-000000000001',6,1,'20000000-0000-4000-8000-000000000001');
insert into public.hand_events(revision_id,sequence,street,kind,seat_index,contributed)
values ('40000000-0000-4000-8000-000000000001',0,'preflop','call',1,'9007199254740993');
select is((select contributed from public.hand_events_exact),'9007199254740993','Exact read preserves integers outside JavaScript safe range');
select throws_ok(
 $$update public.hands set active_revision_id='40000000-0000-4000-8000-000000000001' where id='30000000-0000-4000-8000-000000000001'$$,
 '23503',null,'A draft cannot become active');
select throws_ok(
 $$insert into public.hand_events(revision_id,sequence,street,kind,seat_index) values ('40000000-0000-4000-8000-000000000001',0,'preflop','fold',1)$$,
 '23505',null,'Event sequence is unique within a revision');
update public.hand_revisions set sealed=true where id='40000000-0000-4000-8000-000000000001';
update public.hands set active_revision_id='40000000-0000-4000-8000-000000000001' where id='30000000-0000-4000-8000-000000000001';
select is((select active_revision_id from public.hands where id='30000000-0000-4000-8000-000000000001'),
 '40000000-0000-4000-8000-000000000001'::uuid,'A sealed revision can become active');
select throws_ok(
 $$update public.hands set active_revision_id='40000000-0000-4000-8000-000000000001' where id='30000000-0000-4000-8000-000000000002'$$,
 '23503',null,'An active revision must belong to its hand');
select throws_ok(
 $$update public.hand_revisions set sealed=false where id='40000000-0000-4000-8000-000000000001'$$,
 '23514',null,'A sealed revision cannot be reopened');
select throws_ok(
 $$delete from public.hand_events where revision_id='40000000-0000-4000-8000-000000000001'$$,
 '23514',null,'Evidence on a sealed revision cannot be deleted directly');
select throws_ok(
 $$insert into public.hand_events(revision_id,sequence,street,kind,seat_index) values ('40000000-0000-4000-8000-000000000001',1,'preflop','fold',1)$$,
 '23514',null,'Evidence cannot be appended after sealing');

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
select is((select count(*) from public.hands),0::bigint,'A second user cannot see the first user’s hands');
select is((select count(*) from public.hand_events_exact),0::bigint,'An exact-value view respects the underlying RLS');
select is((select count(*) from public.source_artifacts),0::bigint,'A second user cannot see raw source bytes');
with changed as (update public.hands set active_revision_id=null returning id)
select is((select count(*) from changed),0::bigint,'A second user cannot update the first user’s hands');
with deleted as (delete from public.hands returning id)
select is((select count(*) from deleted),0::bigint,'A second user cannot delete the first user’s hands');
select throws_ok(
 $$insert into public.hands(owner_id,namespace,idempotency_key,mode) values ('10000000-0000-4000-8000-000000000001','live','spoof','cash')$$,
 '42501',null,'A client cannot supply a different owner');
select throws_ok(
 $$insert into public.hero_mappings(namespace,player_id) values ('live','20000000-0000-4000-8000-000000000001')$$,
 '23503',null,'A second user cannot reference another owner’s player');
select throws_ok(
 $$insert into public.session_hand_memberships(session_id,hand_id,hero_player_id,namespace,mode) values ('60000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','live','cash')$$,
 '23503',null,'A second user cannot reference another owner’s session or hand');

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
delete from public.hands where id='30000000-0000-4000-8000-000000000001';
select is((select count(*) from public.hand_revisions),0::bigint,'Deleting the owned hand purges its sealed revision graph');

select * from finish();
rollback;
