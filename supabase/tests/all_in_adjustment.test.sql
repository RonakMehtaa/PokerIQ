begin;
create extension if not exists pgtap with schema extensions;
select plan(21);
insert into auth.users(id,email) values
 ('98100000-0000-4000-8000-000000000001','variance-owner@example.test'),
 ('98100000-0000-4000-8000-000000000002','variance-other@example.test');
insert into poker_private.adjustment_signer(secret) values(repeat('ab',32)) on conflict(singleton) do update set secret=excluded.secret;
set local role authenticated;
select set_config('request.jwt.claim.sub','98100000-0000-4000-8000-000000000001',true);
insert into public.player_identities(id,namespace,source_key)
 values('98200000-0000-4000-8000-000000000001','manual','variance:a'),
       ('98200000-0000-4000-8000-000000000002','manual','variance:b');
insert into public.hands(id,namespace,idempotency_key,mode)
 values('98300000-0000-4000-8000-000000000001','manual','variance:eligible','cash'),
       ('98300000-0000-4000-8000-000000000002','manual','variance:excluded','cash');
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,hero_seat,currency,minor_scale,small_blind,big_blind,occurred_at)
 values('98400000-0000-4000-8000-000000000001','98300000-0000-4000-8000-000000000001','manual','cash',1,'complete','manual',2,1,'CAD',2,100,200,'2026-01-14 00:15Z'),
       ('98400000-0000-4000-8000-000000000002','98300000-0000-4000-8000-000000000002','manual','cash',1,'complete','manual',2,1,'CAD',2,100,200,'2026-01-16 00:15Z');
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
 select r.id,2,i.i,('98200000-0000-4000-8000-'||lpad(i.i::text,12,'0'))::uuid,true,case when i.i=1 then 'BTN_SB' else 'BB' end
 from public.hand_revisions r cross join generate_series(1,2) i(i);
insert into public.hand_events(revision_id,sequence,street,kind,seat_index,contributed,all_in)
 select id,7,'flop','call',1,9800,true from public.hand_revisions;
update public.hand_revisions set sealed=true;
update public.hands h set active_revision_id=r.id from public.hand_revisions r where r.hand_id=h.id;
create function pg_temp.payload(p_rev uuid,p_status text,p_reason text) returns text language sql as $$
 select (jsonb_build_object('revision',p_rev,'owner','98100000-0000-4000-8000-000000000001','engine','nlhe-equity-1',
  'definition','all-in-nlhe-1','status',p_status,'reason',p_reason,'fingerprint',repeat('0',64))
 || case when p_status='ready' then '{
   "method":"exact","street":"flop","sequence":7,"pot":0,"distributable":"20000","outcomes":990,
   "players":[
    {"seat":1,"player":"98200000-0000-4000-8000-000000000001","net":"10000","award":"20000","expectedMicro":"14000000000","equity":{"numerator":"7","denominator":"10"}},
    {"seat":2,"player":"98200000-0000-4000-8000-000000000002","net":"-10000","award":"0","expectedMicro":"6000000000","equity":{"numerator":"3","denominator":"10"}}]
  }'::jsonb else '{}'::jsonb end)::text
$$;
create function pg_temp.attest(p_rev uuid,p_status text,p_reason text default null) returns boolean language sql as $$
 select public.persist_all_in_adjustment(p,encode(extensions.hmac(convert_to(p,'UTF8'),decode(repeat('ab',32),'hex'),'sha256'),'hex'))
 from (select pg_temp.payload(p_rev,p_status,p_reason) p) q
$$;
select is((select count(*) from public.all_in_queue(4,false)),2::bigint,'Bounded queue finds both active candidate revisions');
select throws_ok($$select public.persist_all_in_adjustment('{}',repeat('0',64))$$,'42501',null,'Forged browser payload is rejected');
select throws_ok($$insert into public.all_in_runs(owner_id,revision_id,engine,definition,status,reason,fingerprint) values(auth.uid(),'98400000-0000-4000-8000-000000000001','nlhe-equity-1','all-in-nlhe-1','failed','fake',repeat('0',64))$$,'42501',null,'Authenticated binary cannot write authoritative derivations');
select ok(pg_temp.attest('98400000-0000-4000-8000-000000000001','ready'),'Signed derivation persists');
select ok(not pg_temp.attest('98400000-0000-4000-8000-000000000001','ready'),'Repeating a completed batch leaves evidence intact');
select is((select sum(expected_micro) from public.all_in_awards),20000000000::numeric,'Expected payouts preserve distributable pot exactly');
select ok(pg_temp.attest('98400000-0000-4000-8000-000000000002','failed','derivation_failed'),'Interrupted work records a retryable failure');
select is((select count(*) from public.all_in_queue(4,true)),1::bigint,'Retry scope sees the failed revision');
select ok(pg_temp.attest('98400000-0000-4000-8000-000000000002','excluded','unknown_hole_cards'),'Retry records an exclusion');
select is((select count(*) from public.all_in_queue(4,true)),0::bigint,'Retry does not repeat completed exclusions');
select is(public.all_in_report('{"sample":"descriptive"}','street')#>>'{totals,adjusted}','0','Chart waits for reconciled net from core evidence');
select public.persist_core_statistics(r.id,'core-nlhe-1',jsonb_build_array(jsonb_build_object(
  'seat',1,'player','98200000-0000-4000-8000-000000000001','metric','net','coverage','complete_manual','qualified',true,
  'numerator',case when r.id='98400000-0000-4000-8000-000000000001' then 10000 else -1000 end,'denominator',1,'opportunities',1,'sequences','[]'::jsonb))) from public.hand_revisions r;
select is(public.all_in_report('{"sample":"descriptive"}','street')#>>'{totals,excluded}','1','Excluded all-in remains explicitly classified');
select is(public.all_in_report('{"sample":"descriptive"}','street')#>>'{series,actual,-1,cumulative}','9000000000','Actual series includes both hands');
select is(public.all_in_report('{"sample":"descriptive"}','street')#>>'{series,adjusted,-1,cumulative}','3000000000','Adjusted chart adds covered adjustment and retains excluded actual');
select is(public.all_in_report('{"sample":"descriptive"}','street')#>>'{series,delta,-1,cumulative}','-6000000000','Covered series reconciles to underlying adjustment');
select set_config('request.jwt.claim.sub','98100000-0000-4000-8000-000000000002',true);
select is((select count(*) from public.all_in_awards),0::bigint,'Another owner cannot read award evidence');
select throws_ok($$select pg_temp.attest('98400000-0000-4000-8000-000000000001','ready')$$,'42501',null,'Another owner cannot replay a valid signed payload');
select set_config('request.jwt.claim.sub','98100000-0000-4000-8000-000000000001',true);
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,previous_revision_id,status,origin,capacity,currency,minor_scale)
 values('98400000-0000-4000-8000-000000000003','98300000-0000-4000-8000-000000000002','manual','cash',2,
 '98400000-0000-4000-8000-000000000002','partial','manual',2,'CAD',2);
update public.hand_revisions set sealed=true where id='98400000-0000-4000-8000-000000000003';
update public.hands set active_revision_id='98400000-0000-4000-8000-000000000003' where id='98300000-0000-4000-8000-000000000002';
select ok(not pg_temp.attest('98400000-0000-4000-8000-000000000002','excluded','unknown_hole_cards'),'Stale signed revisions cannot re-enter the current queue');
select is(public.all_in_report('{"sample":"descriptive"}','street')#>>'{totals,excluded}','0','Edited revisions remove old exclusion evidence from active reporting');
select public.delete_hand_library_hand('98300000-0000-4000-8000-000000000001','98400000-0000-4000-8000-000000000001');
select is((select count(*) from public.all_in_awards),0::bigint,'Deleting a hand cascades evidence');
select is(public.all_in_report('{"sample":"descriptive"}','street')#>>'{totals,adjusted}','0','Deleted hands leave active reports');
select * from finish();
rollback;
