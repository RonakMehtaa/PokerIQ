begin;
create extension if not exists pgtap with schema extensions;
select plan(23);
insert into auth.users(id,email) values
 ('96200000-0000-4000-8000-000000000001','finance-owner@example.test'),
 ('96200000-0000-4000-8000-000000000002','finance-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','96200000-0000-4000-8000-000000000001',true);
select is(public.finance_session_report('{}','venue','day',0)#>>'{status,sessions}','0','Empty account has no real activity');
select is(public.finance_hand_report('{}','source','day','money')#>>'{totals,net}',null,'Empty account has no reconciled net');
create function pg_temp.session_fixture(i integer, mode text, settings jsonb, started timestamptz, ended timestamptz)
returns uuid language plpgsql as $$
declare sid uuid := ('96300000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
begin
 perform public.start_live_session(sid,mode::public.poker_mode,settings);
 if ended is not null then perform public.update_live_session(sid,0,gen_random_uuid(),settings,true); end if;
 update public.sessions set started_at=started,ended_at=ended where id=sid;
 return sid;
end $$;
select pg_temp.session_fixture(1,'cash',
 '{"venue":"Maple","currency":"CAD","scale":2,"initial":"200","additional":["100"],"cashOut":"420","expenses":"10","breakSeconds":0,"small":"1","big":"2","entries":[{"kind":"stack","at":"2026-12-02T02:00:00Z","amount":"365"}]}',
 '2026-12-01 22:00Z','2026-12-02 02:00Z');
select pg_temp.session_fixture(2,'cash',
 '{"venue":"Cedar","currency":"CAD","scale":2,"initial":"200","cashOut":"150","expenses":"5","tips":"5","rewards":"10","breakSeconds":0,"small":"2","big":"5"}',
 '2026-12-03 22:00Z','2026-12-04 00:00Z');
select pg_temp.session_fixture(3,'cash','{"venue":"Maple","currency":"CAD","scale":2,"initial":"40","cashOut":"40"}',
 null,'2026-12-05 00:00Z');
select pg_temp.session_fixture(4,'cash','{"venue":"Dollar room","currency":"USD","scale":2,"initial":"100","cashOut":"150","breakSeconds":0}',
 '2026-12-05 02:00Z','2026-12-05 03:00Z');
select pg_temp.session_fixture(5,'cash','{"venue":"Maple","currency":"CAD","scale":2,"initial":"40"}',
 '2026-12-06 00:00Z','2026-12-06 02:00Z');
select pg_temp.session_fixture(6,'tournament','{"venue":"Tournament Room","currency":"CAD","scale":2,"initial":"100","payout":"300","fees":"10","bounties":"20"}',
 '2026-12-06 00:00Z','2026-12-06 02:00Z');
select pg_temp.session_fixture(7,'cash','{"venue":"Open room","currency":"CAD","scale":2,"initial":"80"}',
 '2026-12-07 00:00Z',null);
create function pg_temp.details(i integer) returns jsonb language sql as $$
select public.finance_session_detail(('96300000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'America/Toronto',0)
$$;
create function pg_temp.ledger(filters jsonb default '{}') returns jsonb language sql as $$
select public.finance_session_report('{"mode":"cash","unit":"CAD:2","zone":"America/Toronto","calendar":"2026-12"}'::jsonb||filters,'venue','day',0)
$$;
select is(pg_temp.details(1)#>>'{session,before}','12000','Multiple buy-ins and actual cash-out yield CAD 120 poker result');
select is(pg_temp.details(1)#>>'{session,net}','11000','Expense leaves CAD 110, independently of stack checkpoint');
select is((pg_temp.details(1)#>>'{session,net}')::numeric*3600/(pg_temp.details(1)#>>'{session,sec}')::numeric,2750::numeric,'Four hours gives CAD 27.50 hourly');
select is(pg_temp.details(2)#>>'{session,net}','-5000','Expense, tip and reward offset separately on losing session');
select is(pg_temp.details(3)#>>'{session,net}','0','Break-even is known zero');
select is(pg_temp.details(3)#>>'{session,sec}',null,'Missing duration stays unknown');
select is(pg_temp.details(5)#>>'{session,status}','incomplete','Missing financials are incomplete');
select is(pg_temp.details(7)#>>'{session,status}','active','Open session remains active');
select is(pg_temp.details(7)#>>'{session,net}',null,'Active buy-in never implies a finalized loss');
select is(pg_temp.details(6)#>>'{session,unit}','tourmoney:CAD:2','Tournament cash ledger has its own unit');
select is(pg_temp.details(6)#>>'{session,net}','21000','Tournament fees and bounties affect tournament cash');
select is(pg_temp.ledger()#>>'{totals,net}','6000','CAD result excludes USD and tournament cash');
select is(pg_temp.ledger()#>>'{series,-1,cumulative}','6000','Cumulative endpoint matches selected total');
select is(pg_temp.ledger()#>>'{risk,max_drawdown}','5000','Chronological peak-to-trough drawdown');
select is(pg_temp.ledger()#>>'{risk,current_drawdown}','5000','Current drawdown from earlier peak');
select is((pg_temp.ledger()#>>'{totals,timed_net}')::numeric*3600/(pg_temp.ledger()#>>'{totals,timed_sec}')::numeric,1000::numeric,'Aggregate hourly is CAD 10 by weighting eligible durations');
select is(pg_temp.ledger('{"start":"2026-12-01","end":"2026-12-02"}')#>>'{totals,net}','11000','Local day includes December 2 UTC cash-out in December 1 Toronto');
select is(pg_temp.ledger('{"venue":"Cedar","small":"200","big":"500","outcome":"loss"}')#>>'{totals,net}','-5000','Venue, stakes and outcome filters agree');
select public.update_live_session('96300000-0000-4000-8000-000000000001',1,gen_random_uuid(),
  (select settings||'{"cashOut":"425"}'::jsonb from public.live_session_details where session_id='96300000-0000-4000-8000-000000000001'),false);
select is(pg_temp.details(1)#>>'{session,net}','11500','Editing finalized cash-out updates reporting');
select set_config('request.jwt.claim.sub','96200000-0000-4000-8000-000000000002',true);
select is(pg_temp.details(1),null,'Another owner cannot read session detail');
select is(pg_temp.ledger()#>>'{totals,net}',null,'Another owner cannot read totals');
select * from finish();
rollback;
