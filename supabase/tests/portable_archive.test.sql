begin;
create extension if not exists pgtap with schema extensions;
select plan(25);
insert into auth.users(id,email) values
('a1100000-0000-4000-8000-000000000001','archive-source@example.test'),
('a1100000-0000-4000-8000-000000000002','archive-target@example.test'),
('a1100000-0000-4000-8000-000000000003','archive-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000001',true);
insert into public.player_identities(id,namespace,source_key)
values('a1200000-0000-4000-8000-000000000001','manual','test-hero');
insert into public.hands(id,namespace,idempotency_key,mode)
values('a1210000-0000-4000-8000-000000000001','manual','synthetic-archive-hand','cash');
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,currency,minor_scale,hero_seat,small_blind,big_blind)
values('a1220000-0000-4000-8000-000000000001','a1210000-0000-4000-8000-000000000001','manual','cash',1,'partial','manual',2,'CAD',2,1,50,9007199254740993);
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,position,dealt_in)
values('a1220000-0000-4000-8000-000000000001',2,1,'a1200000-0000-4000-8000-000000000001','BTN_SB',true);
update public.hand_revisions set sealed=true where id='a1220000-0000-4000-8000-000000000001';
update public.hands set active_revision_id='a1220000-0000-4000-8000-000000000001' where id='a1210000-0000-4000-8000-000000000001';
select public.set_hand_library_note('a1210000-0000-4000-8000-000000000001','archive test note',array['Review later']);
select is(public.archive_snapshot(false)->'hand_revisions'->0->>'big_blind','9007199254740993','Snapshot serializes exact values as decimal strings');
select is(jsonb_typeof(public.archive_snapshot(false)->'hand_revisions'->0->'big_blind'),'string','Money is not JSON numeric');
select ok(not (public.archive_snapshot(false)->'hands'->0 ? 'owner_id'),'Archive strips ownership');
create temporary table a_fixture as select public.archive_snapshot(false) data;
create temporary table a_jobs(name text,id uuid);
create function pg_temp.stage_job(job uuid) returns void language plpgsql as $$
declare d jsonb:=(select data from a_fixture);
begin
  perform public.archive_stage(job,repeat('a',64),0,jsonb_build_array(
    jsonb_build_object('kind','player_identities','row',d->'player_identities'->0)));
  perform public.archive_stage(job,repeat('a',64),1,jsonb_build_array(
    jsonb_build_object('kind','hands','row',d->'hands'->0,'children',jsonb_build_object(
      'hand_revisions',d->'hand_revisions','hand_seats',d->'hand_seats','user_notes',d->'user_notes'))));
  perform public.archive_ready(job,repeat('a',64),2,'{}');
end $$;
select set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000002',true);
select is(jsonb_array_length(public.archive_snapshot(false)->'hands'),0,'Foreign source rows are outside the snapshot');
insert into a_jobs values('original',public.archive_start(100));
select pg_temp.stage_job((select id from a_jobs where name='original'));
select is((select count(*) from public.hands),0::bigint,'Preview stages no poker changes');
select set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000003',true);
select is((select count(*) from public.archive_restore_jobs),0::bigint,'Restore job is private');
select throws_ok($$select public.archive_step((select id from a_jobs where name='original'),0)$$,'42501',null,'Foreign owner cannot advance a job');
select set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000002',true);
select is((public.archive_step((select id from a_jobs where name='original'),0)).state,'restoring','First chunk commits resumable progress');
select is((public.archive_step((select id from a_jobs where name='original'),0)).next_chunk,1,'Repeated committed cursor does not replay writes');
select is((select count(*) from public.hands),0::bigint,'Unstarted hand group is not visible');
select is((public.archive_step((select id from a_jobs where name='original'),1)).state,'complete','Last group completes the restore');
select is((select count(*) from public.hands),1::bigint,'Fresh destination has one hand');
select is((select owner_id from public.hands),'a1100000-0000-4000-8000-000000000002'::uuid,'Ownership is remapped');
select isnt((select id from public.hands),'a1210000-0000-4000-8000-000000000001'::uuid,'Stored UUIDs are remapped');
select is((select big from public.hand_library),'9007199254740993','Restored exact amount is unchanged');
select is((select note from public.hand_library),'archive test note','Restored note follows the hand');
insert into a_jobs values('again',public.archive_start(100));
select pg_temp.stage_job((select id from a_jobs where name='again'));
select public.archive_step((select id from a_jobs where name='again'),0);
select is((public.archive_step((select id from a_jobs where name='again'),1)).results->>'duplicate','2','Both units deduplicate on repeated restore');
select is((select count(*) from public.hands),1::bigint,'Repeated archive cannot create duplicate hands');
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,previous_revision_id,status,origin,capacity,currency,minor_scale,small_blind,big_blind)
select 'a1220000-0000-4000-8000-000000000003',h.id,h.namespace,h.mode,2,h.active_revision_id,'partial','manual',2,'CAD',2,50,200 from public.hands h;
update public.hand_revisions set sealed=true where id='a1220000-0000-4000-8000-000000000003';
update public.hands set active_revision_id='a1220000-0000-4000-8000-000000000003';
insert into a_jobs values('older',public.archive_start(100));
select pg_temp.stage_job((select id from a_jobs where name='older'));
select public.archive_step((select id from a_jobs where name='older'),0);
select is((public.archive_step((select id from a_jobs where name='older'),1)).results->>'conflict','1','An older backup reports the newer revision as a conflict');
select is((select big from public.hand_library),'200','Restore preserves the destination active revision');
select throws_ok($$insert into storage.objects(bucket_id,name) values('pokeriq-archives',
 'a1100000-0000-4000-8000-000000000001/a1210000-0000-4000-8000-000000000001.zip')$$,
 '42501',null,'A user cannot write another owner archive path');
select public.delete_hand_library_hand(id,active_revision_id) from public.hands;
insert into a_jobs values('deleted',public.archive_start(100));
select pg_temp.stage_job((select id from a_jobs where name='deleted'));
select public.archive_step((select id from a_jobs where name='deleted'),0);
select is((public.archive_step((select id from a_jobs where name='deleted'),1)).results->>'conflict','1','A locally deleted hand is flagged as a conflict');
select is((select count(*) from public.hands),0::bigint,'Deleted hand is not resurrected');
select is(jsonb_array_length(public.archive_snapshot(false)->'hands'),0,'Deleted hand is absent from the snapshot');
insert into a_jobs values('bad',public.archive_start(100));
select public.archive_stage((select id from a_jobs where name='bad'),repeat('b',64),0,jsonb_build_array(
  jsonb_build_object('kind','player_identities','row',((select data from a_fixture)->'player_identities'->0)||'{"owner_id":"a1100000-0000-4000-8000-000000000001"}')));
select public.archive_ready((select id from a_jobs where name='bad'),repeat('b',64),1,'{}');
select is((public.archive_step((select id from a_jobs where name='bad'),0)).results->>'invalid','1','SQL rejects supplied ownership even below the application');
select * from finish();
rollback;
