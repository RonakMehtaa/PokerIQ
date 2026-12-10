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
\if :{?advanced}
create temporary table payload as
select 'advanced-nlhe-1'::text version,
  jsonb_agg(jsonb_build_object('seat',2,'player','97000000-0000-4000-8000-000000000002',
    'coverage','complete_manual','position','BB','metric',m,'qualified',m<>'advanced_context',
    'reason',null,'sequences','[]'::jsonb,'denominator',case when m='advanced_context' then 0 else 1 end,
    'opportunities',case when m='advanced_context' then 0 else 1 end,
    'numerator',case when m='advanced_context' then 0 else 1 end,
    'opportunityKey',case when m='advanced_context' then 'player-hand' else 'flop:oop' end,
    'context',case when m='advanced_context' then '{"pot":"single_raised","tableSize":2,"flopPlayers":2,"flopCohort":"heads_up","flopPosition":"oop","aggressor":"no","depth":"80to119","starting":"AKs","cardCoverage":"known"}'::jsonb
      else '{"street":"flop","relative":"oop"}'::jsonb end
  )) data from unnest(array['open_limp','limp_call','limp_fold','limp_raise','cold_call','squeeze','fold_to_four_bet','steal_attempt','steal_success','sb_fold_steal','bb_fold_steal','sb_call_steal','bb_call_steal','sb_raise_steal','bb_raise_steal','cbet_flop','cbet_turn','cbet_river','delayed_cbet_turn','fold_cbet_flop','fold_cbet_turn','fold_cbet_river','call_cbet','raise_cbet','donk_flop','donk_turn','donk_river','check_raise_flop','check_raise_turn','check_raise_river','fold_check_raise','fold_bet_flop','fold_bet_turn','fold_bet_river','call_bet_flop','call_bet_turn','call_bet_river','raise_bet_flop','raise_bet_turn','raise_bet_river','probe_turn','probe_river','double_barrel','triple_barrel','wtsd','wsd','wwsf','saw_flop','saw_turn','saw_river','showdowns','won_showdown','won_no_showdown','position_af','position_afq','rfi','advanced_context']) m;
\else
create temporary table payload as
select 'core-nlhe-1'::text version, jsonb_agg(jsonb_build_object('seat',2,'player','97000000-0000-4000-8000-000000000002',
  'coverage','complete_manual','position','BB','metric',m,'qualified',m in ('hands','net','awards','contributions','returns','wins','losses','break_even','average_net','bb100'),
  'reason',case when m not in ('hands','net','awards','contributions','returns','wins','losses','break_even','average_net','bb100') then 'no_voluntary_decision' end,
  'sequences','[]'::jsonb,'denominator',case when m in ('hands','net','awards','contributions','returns','wins','losses','break_even','average_net','bb100') then 1 else 0 end,
  'opportunities',case when m in ('hands','net','awards','contributions','returns','wins','losses','break_even','average_net','bb100') then 1 else 0 end,
  'numerator',case when m in ('awards','contributions') then 100 when m in ('net','returns','average_net','bb100') then 50 when m in ('hands','wins') then 1 else 0 end
)) data from unnest(array['hands','vpip','pfr','three_bet','four_bet','cold_four_bet','fold_to_three_bet',
  'fold_to_three_bet_opener','fold_to_three_bet_other','af','afq','af_flop','afq_flop','af_turn','afq_turn','af_river','afq_river',
  'net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net']) m;
\endif
select version,jsonb_array_length(data) as evidence_rows_per_revision from payload \gset
\timing on
\echo Persist 10000 revisions using the production RPC, :evidence_rows_per_revision rows per revision
do $$begin
  perform public.persist_core_statistics(f.revision,p.version,p.data)
    from fixture f cross join payload p where f.i<=10000;
end$$;
-- Collect planner statistics after the bulk insert, outside timed queries.
reset role;
analyze public.metric_evidence;
analyze public.metric_revision_runs;
analyze public.hands;
analyze public.hand_revisions;
analyze public.hand_seats;
set local role authenticated;
\echo Aggregate all benchmark player-hands
select public.statistics_totals(:'version','{"sample":"descriptive"}')->>'recorded' recorded;
\echo Aggregate a filtered currency and date window
select public.statistics_totals(:'version','{"sample":"descriptive","currency":"CAD","from":"2026-04-01T00:00:00Z","through":"2026-07-01T00:00:00Z"}')->>'recorded' recorded;
\if :{?advanced}
\echo Aggregate by preflop and action position
select public.statistics_totals(:'version','{"sample":"descriptive","position":"BB","relative":"oop"}')->>'recorded' recorded;
\echo Aggregate using both hand and action filters
select public.statistics_totals(:'version','{"sample":"descriptive","starting":"AKs","pot":"single_raised","street":"flop","relative":"oop","currency":"CAD","from":"2026-04-01T00:00:00Z","through":"2026-07-01T00:00:00Z"}')->>'recorded' recorded;
\endif
\echo Persist one incremental revision
select public.persist_core_statistics(f.revision,p.version,p.data) from fixture f cross join payload p where f.i=10001;
\timing off
rollback;
