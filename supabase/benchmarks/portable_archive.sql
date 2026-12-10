\set ON_ERROR_STOP on
-- Run only through the local Docker container's Unix socket.
do $$ begin
  if inet_server_addr() is not null then raise exception 'This benchmark requires the isolated local socket'; end if;
end $$;
begin;
insert into auth.users(id,email) values('a8100000-0000-4000-8000-000000000001','archive-bench-source@example.test');
set local role authenticated;
set local request.jwt.claim.sub='a8100000-0000-4000-8000-000000000001';
insert into public.player_identities(id,namespace,source_key) values
 ('a8200000-0000-4000-8000-000000000001','manual','Button'),
 ('a8200000-0000-4000-8000-000000000002','manual','Blind');
create temporary table benchmark_hands as
select n,gen_random_uuid() hand,gen_random_uuid() revision,gen_random_uuid() pot
from generate_series(1,10000) n;
insert into public.hands(id,namespace,idempotency_key,mode)
select hand,'manual','bench:'||n,'cash' from benchmark_hands;
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,occurred_at,hero_seat,button_seat,small_blind,big_blind,currency,minor_scale)
select revision,hand,'manual','cash',1,'complete','manual',2,'2026-01-01'::timestamptz+make_interval(mins=>n),2,1,50,100,
case when n%2=0 then 'USD' else 'CAD' end,2 from benchmark_hands;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,position,dealt_in,starting_stack,ending_stack)
select revision,2,i,case when i=1 then 'a8200000-0000-4000-8000-000000000001'::uuid else 'a8200000-0000-4000-8000-000000000002'::uuid end,
  case when i=1 then 'BTN_SB' else 'BB' end,true,10000,case when i=1 then 9950 else 10050 end
from benchmark_hands cross join generate_series(1,2) i;
insert into public.hand_events(revision_id,sequence,street,kind,seat_index,forced_bet,contributed,returned)
select revision,seq,'preflop',kind::public.poker_event_kind,seat,forced::public.poker_forced_bet,contributed,returned
from benchmark_hands cross join (values
 (0,'post',1,'small_blind',50,null),(1,'post',2,'big_blind',100,null),
 (2,'fold',1,null,null,null),(3,'return',2,null,null,50)) e(seq,kind,seat,forced,contributed,returned);
insert into public.observed_cards(revision_id,seat_index,slot,card,visibility)
select revision,2,slot,case when slot=1 then 'As' else 'Kc' end,'known' from benchmark_hands cross join generate_series(1,2) slot;
insert into public.pots(id,revision_id,pot_index,gross,rake,fees,eligibility_known)
select pot,revision,0,100,0,0,true from benchmark_hands;
insert into public.pot_eligibility(revision_id,pot_id,seat_index) select revision,pot,2 from benchmark_hands;
insert into public.pot_awards(revision_id,pot_id,seat_index,runout,amount) select revision,pot,2,0,100 from benchmark_hands;
update public.hand_revisions set sealed=true where id in(select revision from benchmark_hands);
update public.hands h set active_revision_id=b.revision from benchmark_hands b where h.id=b.hand;
with started as materialized (select clock_timestamp() at),
data as materialized (select public.archive_snapshot(false) records,at from started)
select jsonb_build_object('snapshotMs',extract(epoch from clock_timestamp()-at)*1000,'data',records) from data;
rollback;
