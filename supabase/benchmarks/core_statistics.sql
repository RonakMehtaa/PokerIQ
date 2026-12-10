\set ON_ERROR_STOP on
-- Run through psql on the local Supabase Docker container's Unix socket.
do $$begin
  if inet_server_addr() is not null then raise exception 'This benchmark requires the isolated local socket'; end if;
end$$;
begin;
insert into auth.users(id,email) values('97000000-0000-4000-8000-000000000001','stats-bench@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','97000000-0000-4000-8000-000000000001',true);
insert into public.player_identities(id,namespace,source_key) values('97000000-0000-4000-8000-000000000002','manual','bench');
create temporary table fixture as
select i,gen_random_uuid() hand,gen_random_uuid() revision from generate_series(1,10001) i;
insert into public.hands(id,namespace,idempotency_key,mode)
select hand,'manual','bench:'||i,'cash' from fixture;
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,
  occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind)
select revision,hand,'manual','cash',1,'complete','manual',2,
  '2026-01-01'::timestamptz+make_interval(hours=>i),2,case when i%2=0 then 'CAD' else 'USD' end,2,
  case when i%3=0 then 50 else 100 end,case when i%3=0 then 100 else 200 end
from fixture;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
select revision,2,2,'97000000-0000-4000-8000-000000000002',true,'BB' from fixture;
update public.hand_revisions set sealed=true where id in(select revision from fixture);
update public.hands h set active_revision_id=f.revision from fixture f where h.id=f.hand;
create temporary table payload as
select jsonb_agg(jsonb_build_object('seat',2,'player','97000000-0000-4000-8000-000000000002',
  'coverage','complete_manual','position','BB','metric',m,'qualified',m in ('hands','net','awards','contributions','returns','wins','losses','break_even','average_net','bb100'),
  'reason',case when m not in ('hands','net','awards','contributions','returns','wins','losses','break_even','average_net','bb100') then 'no_voluntary_decision' end,
  'sequences','[]'::jsonb,'denominator',case when m in ('hands','net','awards','contributions','returns','wins','losses','break_even','average_net','bb100') then 1 else 0 end,
  'opportunities',case when m in ('hands','net','awards','contributions','returns','wins','losses','break_even','average_net','bb100') then 1 else 0 end,
  'numerator',case when m in ('awards','contributions') then 100 when m in ('net','returns','average_net','bb100') then 50 when m in ('hands','wins') then 1 else 0 end
)) data from unnest(array['hands','vpip','pfr','three_bet','four_bet','cold_four_bet','fold_to_three_bet',
  'fold_to_three_bet_opener','fold_to_three_bet_other','af','afq','af_flop','afq_flop','af_turn','afq_turn','af_river','afq_river',
  'net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net']) m;
\timing on
\echo Persist 10000 revisions using the production RPC, 27 rows per revision
do $$begin
  perform public.persist_core_statistics(f.revision,'core-nlhe-1',p.data)
    from fixture f cross join payload p where f.i<=10000;
end$$;
\echo Aggregate all benchmark player-hands
select public.statistics_totals('core-nlhe-1','{"sample":"descriptive"}')->>'recorded' recorded;
\echo Aggregate a filtered currency and date window
select public.statistics_totals('core-nlhe-1','{"sample":"descriptive","currency":"CAD","from":"2026-04-01T00:00:00Z","through":"2026-07-01T00:00:00Z"}')->>'recorded' recorded;
\echo Persist one incremental revision
select public.persist_core_statistics(f.revision,'core-nlhe-1',p.data) from fixture f cross join payload p where f.i=10001;
\timing off
rollback;
