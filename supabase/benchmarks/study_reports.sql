\set ON_ERROR_STOP on
do $$begin
  if inet_server_addr() is not null then raise exception 'Use the isolated local Supabase socket'; end if;
end$$;
begin;
insert into auth.users(id,email) values('98000000-0000-4000-8000-000000000001','study-bench@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','98000000-0000-4000-8000-000000000001',true);
\if :{?workspace}
\set seat_count 1
\else
\set seat_count 3
\endif
\if :{?hands}
\else
\set hands 10000
\endif
create temp table actors as select i,gen_random_uuid() id from generate_series(1,:seat_count) i;
insert into public.player_identities(id,namespace,source_key,alias)
  select id,'manual','study:'||i,'Synthetic player '||i from actors;
create temp table sample as select i,gen_random_uuid() hand,gen_random_uuid() rev from generate_series(1,:hands) i;
insert into public.hands(id,namespace,idempotency_key,mode)
  select hand,'manual','study:'||i,'cash' from sample;
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind)
  select rev,hand,'manual','cash',1,'complete','manual',6,'2026-01-01'::timestamptz+make_interval(hours=>i),1,
    case when i%2=0 then 'CAD' else 'USD' end,2,50,100 from sample;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
  select s.rev,6,a.i,a.id,true,(array['UTG','HJ','CO','BTN','SB','BB'])[(s.i+a.i)%6+1]
  from sample s cross join actors a;
\if :{?variance}
insert into public.hand_events(revision_id,sequence,street,kind,seat_index,contributed,all_in)
 select rev,7,'flop','call',1,9800,true from sample where i%10=0;
\endif
\if :{?analysis}
insert into public.hand_events(revision_id,sequence,street,kind,seat_index,forced_bet,contributed,runout)
select rev,e.sequence,e.street::public.poker_street,e.kind::public.poker_event_kind,e.seat,e.forced::public.poker_forced_bet,e.contributed,e.runout
from sample cross join (values (0,'preflop','post',1,'small_blind',50,null::int),
 (1,'preflop','post',2,'big_blind',100,null),(2,'preflop','call',1,null,50,null),(3,'preflop','check',2,null,null,null),
 (4,'flop','deal',null,null,null,0),(5,'flop','check',1,null,null,null),
 (6,'flop','bet',2,null,100,null),(7,'flop','call',1,null,100,null)) e(sequence,street,kind,seat,forced,contributed,runout)
where i%3<>0;
insert into public.observed_cards(revision_id,runout,slot,card,visibility)
select rev,0,k,c,'known' from sample cross join (values(1,'2s'),(2,'3s'),(3,'4s')) x(k,c)
where i%3<>0;
\endif
update public.hand_revisions set sealed=true where id in(select rev from sample);
update public.hands h set active_revision_id=s.rev from sample s where h.id=s.hand;
create temp table classes as
with ranks as (select r,i from unnest(string_to_array('A,K,Q,J,T,9,8,7,6,5,4,3,2',',')) with ordinality t(r,i))
select row_number() over(order by a.i,b.i) i,
  case when a.i=b.i then a.r||b.r when a.i<b.i then a.r||b.r||'s' else b.r||a.r||'o' end class
from ranks a cross join ranks b;
create temp table payload as
select s.i,jsonb_agg(jsonb_build_object('player',a.id,'seat',a.i,'metric',m,'reason',null,'sequences','[]'::jsonb,'coverage','complete_manual',
  'qualified',true,'numerator',case when m in ('net','bb100','average_net') then (s.i%31)-15 when m='hands' then 1 else (s.i+a.i)%2 end,
  'denominator',1,'opportunities',1,'position',(array['UTG','HJ','CO','BTN','SB','BB'])[(s.i+a.i)%6+1])) core
from sample s cross join actors a cross join unnest(array['hands','vpip','pfr','three_bet','four_bet','af','afq','net','bb100','average_net','wins','losses']) m
group by s.i;
create temp table more as
select s.i,jsonb_agg(jsonb_build_object('player',a.id,'seat',a.i,'metric',m,'reason',null,'sequences','[]'::jsonb,'coverage','complete_manual',
  'qualified',m<>'advanced_context','numerator',(s.i+a.i)%2,'denominator',1,'opportunities',1,
  'position',(array['UTG','HJ','CO','BTN','SB','BB'])[(s.i+a.i)%6+1],
  'context',case when m='advanced_context' then jsonb_build_object('starting',c.class,'tableSize',3,'cardCoverage','known','pot','single_raised')
    when m in ('cbet_flop','position_afq') then jsonb_build_object('street','flop','relative',case when s.i%2=0 then 'ip' else 'oop' end)
    else '{}' end)) advanced
from sample s cross join actors a join classes c on c.i=(s.i+a.i)%169+1
cross join unnest(array['advanced_context','rfi','cold_call','steal_attempt','wtsd','cbet_flop','position_afq']) m
group by s.i;
-- Seed version rows and evidence in bulk. The measured operations are read queries.
insert into public.calculation_versions(calculation_key,version,metadata) values
  ('core_statistics','core-nlhe-1','{}'),('core_statistics','advanced-nlhe-1','{}');
insert into public.metric_revision_runs(revision_id,calculation_version_id,status)
  select s.rev,v.id,'ready' from sample s cross join public.calculation_versions v;
insert into public.metric_evidence(revision_id,seat_index,player_id,calculation_version_id,metric_key,opportunity_key,
  eligibility,numerator,denominator,opportunities,supporting_sequences,coverage,evidence_position,evidence_context)
select s.rev,e.seat,e.player,v.id,e.metric,'player-hand',case when e.qualified then 'eligible' else 'ineligible' end,
  e.numerator,e.denominator,e.opportunities,e.sequences,e.coverage,e.position,coalesce(e.context,'{}')
from sample s join payload p using(i) join more m using(i)
cross join public.calculation_versions v
cross join lateral jsonb_to_recordset(case when v.version='core-nlhe-1' then p.core else m.advanced end)
   as e(seat smallint,player uuid,metric text,qualified boolean,numerator numeric(40,0),denominator bigint,
     opportunities bigint,sequences integer[],coverage text,position text,context jsonb);
reset role;
analyze public.hands;
analyze public.hand_revisions;
analyze public.hand_seats;
analyze public.metric_revision_runs;
analyze public.metric_evidence;
set local role authenticated;
\if :{?workspace}
set local statement_timeout='60s';
\timing on
\echo Analytical Overview with :hands revisions and one synthetic hero seat each
select report.value#>>'{totals,observed}' observed,pg_column_size(report.value) bytes
from (select public.poker_workspace_overview('{"sample":"descriptive"}','money') value) report;
\echo Scoped Overview for USD in the first calendar month
select report.value#>>'{totals,observed}' observed,pg_column_size(report.value) bytes
from (select public.poker_workspace_overview('{"sample":"descriptive","from":"2026-01-01T00:00:00Z","through":"2026-02-01T00:00:00Z","scopeUnit":"USD:2"}','money') value) report;
\echo Core and advanced My Statistics queries on that same USD scope
select public.statistics_totals('core-nlhe-1','{"sample":"descriptive","from":"2026-01-01T00:00:00Z","through":"2026-02-01T00:00:00Z","scopeUnit":"USD:2"}')->>'selected';
select public.statistics_totals('advanced-nlhe-1','{"sample":"descriptive","from":"2026-01-01T00:00:00Z","through":"2026-02-01T00:00:00Z","scopeUnit":"USD:2"}')->>'selected';
rollback;
\quit
\endif
\if :{?diagnostics}
create function pg_temp.d(p_from text,p_to text) returns jsonb language sql as $$
select jsonb_build_object('version',1,'population','descriptive','filter',jsonb_build_object('join','and','nodes',
 jsonb_build_array(jsonb_build_object('field','occurred_at','op','range','values',jsonb_build_array(p_from,p_to)))))
$$;
\timing on
\echo Diagnostic cohort comparison and aggregation on two 50-day windows
select jsonb_build_object('matched',report.value->'samples','overlap',report.value->'overlap',
  'rate_tallies',jsonb_array_length(report.value->'rates'),'bytes',pg_column_size(report.value))
from (select public.study_diagnostics(pg_temp.d('2026-01-01','2026-02-19'),pg_temp.d('2026-02-20','2026-04-10'),
 array['vpip','pfr','three_bet','rfi','wtsd','cbet_flop']) value) report;
\echo Eligible historical replay queue on the same first window
select public.analysis_report(jsonb_build_object('version',1,'sample',pg_temp.d('2026-01-01','2026-02-19'),
 'metrics',jsonb_build_array('vpip'),'groups','[]'::jsonb,'cashOnly',true),0,24,
 '{"metric":"vpip","bucket":"denominator","unit":"rate"}',true)->>'total';
rollback;
\quit
\endif
\if :{?analysis}
create function pg_temp.f(n jsonb default '[]') returns jsonb language sql as $$
select jsonb_build_object('version',1,'population','descriptive','filter',jsonb_build_object('join','and','nodes',n))
$$;
create function pg_temp.c(f jsonb default pg_temp.f(),g jsonb default '[]',b jsonb default null) returns jsonb language sql as $$
select jsonb_strip_nulls(jsonb_build_object('version',1,'sample',f,'compare',b,'groups',g,'metrics','["hands","net","vpip","pfr","cbet_flop"]'::jsonb))
$$;
\timing on
\echo Observation plan
explain (costs,verbose false) select sum(pg_column_size(facts)) from public.analysis_observations;
\echo basic date filter and 24-row page
select public.analysis_report(pg_temp.c(pg_temp.f('[{"field":"occurred_at","op":"range","values":["2026-02-01","2026-02-28"]}]')))->>'total';
\echo combined date, cash unit and position
select public.analysis_report(pg_temp.c(pg_temp.f('[{"field":"occurred_at","op":"range","values":["2026-02-01","2026-02-28"]},{"field":"currency","op":"eq","values":["CAD"]},{"field":"position","op":"eq","values":["BTN"]}]')))->>'total';
\echo nested groups and action sequence
select public.analysis_report(pg_temp.c(pg_temp.f('[{"join":"or","nodes":[{"field":"position","op":"eq","values":["BTN"]},{"field":"currency","op":"eq","values":["CAD"]}]},{"sequence":[{"street":"flop","actor":"hero","action":"check"},{"street":"flop","actor":"opponent","action":"bet"},{"street":"flop","actor":"hero","action":"call"}],"consecutive":true}]')))->>'total';
\echo custom report with two grouping dimensions
select jsonb_array_length(public.analysis_report(pg_temp.c(pg_temp.f(),'["position","pot"]'))->'groups');
\echo overlapping sample comparison
select public.analysis_report(pg_temp.c(pg_temp.f('[{"field":"currency","op":"eq","values":["CAD"]}]'),'["month"]',
 pg_temp.f('[{"field":"position","op":"eq","values":["BTN"]}]')))->>'overlap';
\echo page and evidence replay queue
select jsonb_array_length(public.analysis_report(pg_temp.c(),5000,24,'{}',true)->'rows');
select jsonb_array_length(public.analysis_report(pg_temp.c(),1000,3,'{"metric":"vpip","bucket":"numerator","unit":"rate"}',true)->'rows');
\echo 5000-row export payload
select pg_column_size(public.analysis_report(pg_temp.c(pg_temp.f('[{"field":"currency","op":"eq","values":["CAD"]}]')),0,5000,'{}',true));
\echo physical query plan for underlying observations
explain (analyze,buffers,summary) select sum(pg_column_size(facts)) from public.analysis_observations;
rollback;
\quit
\endif
select public.start_live_session('96300000-0000-4000-8000-000000000001','cash','{"venue":"Bench","currency":"CAD","scale":2,"initial":"100","cashOut":"200","breakSeconds":0}');
select public.update_live_session('96300000-0000-4000-8000-000000000001',0,gen_random_uuid(),'{"venue":"Bench","currency":"CAD","scale":2,"initial":"100","cashOut":"200","breakSeconds":0}',true);
insert into public.sessions(namespace,mode,hero_player_id,label,started_at,ended_at,currency,minor_scale)
select s.namespace,s.mode,s.hero_player_id,'Bench',now()-make_interval(days=>i,hours=>4),now()-make_interval(days=>i),'CAD',2
from public.sessions s cross join generate_series(1,99) i;
insert into public.live_session_details(session_id,hero_player_id,mode,settings)
select s.id,s.hero_player_id,s.mode,'{"venue":"Bench","currency":"CAD","scale":2,"initial":"100","cashOut":"200","breakSeconds":0}'
from public.sessions s where s.id<>'96300000-0000-4000-8000-000000000001';
\if :{?variance}
reset role;
-- Seed synthetic results to isolate reporting query performance.
insert into public.all_in_runs(owner_id,revision_id,engine,definition,status,reason,fingerprint,method,lock_street,lock_sequence,pot_index,distributable,outcomes)
 select '98000000-0000-4000-8000-000000000001',rev,'nlhe-equity-1','all-in-nlhe-1',
    case when i%30=0 then 'ready' else 'excluded' end,
    case when i%30<>0 then 'unknown_hole_cards' end,repeat('0',64),
    case when i%30=0 then 'exact' end,case when i%30=0 then 'flop'::public.poker_street end,
    case when i%30=0 then 7 end,case when i%30=0 then 0 end,
    case when i%30=0 then 20000 end,case when i%30=0 then 990 end
 from sample where i%10=0 and i%40<>0;
insert into public.all_in_awards(owner_id,revision_id,engine,definition,seat,player_id,net,award,expected_micro,equity_n,equity_d)
 select r.owner_id,r.revision_id,r.engine,r.definition,a.i,a.id,
    case when a.i=1 then s.i%31-15 else 15-s.i%31 end,
    case when a.i=1 then 20000 else 0 end,10000000000,1,2
 from public.all_in_runs r join sample s on s.rev=r.revision_id cross join actors a
 where r.status='ready' and a.i<=2;
analyze public.all_in_runs;
analyze public.all_in_awards;
analyze public.hand_events;
set local role authenticated;
\timing on
\echo 10000 hands, 1000 all-in candidates with eligible, excluded and queued examples
select public.all_in_report('{"sample":"descriptive","unit":"CAD:2"}','street')->'totals';
select jsonb_array_length(public.all_in_report_rows('{"sample":"descriptive","unit":"CAD:2"}',0,25));
select count(*) from public.all_in_queue(5,false);
\else
\timing on
\echo Hero profile and both versions
select jsonb_array_length(public.study_report('{"sample":"descriptive"}','player',array['hero'],
  array['hands','vpip','pfr','three_bet','four_bet','af','afq','net','bb100','average_net','wins','losses','rfi','cold_call','steal_attempt','wtsd','cbet_flop','position_afq'])->'rows');
\echo Preflop positions across both units
select jsonb_array_length(public.study_report('{"sample":"descriptive"}','position',array['hero'],
  array['hands','vpip','pfr','three_bet','rfi','cold_call','steal_attempt','net','bb100'])->'rows');
\echo Relative position
select jsonb_array_length(public.study_report('{"sample":"descriptive"}','relative',array['hero'],
  array['position_afq','cbet_flop'])->'rows');
\echo All starting classes in one query
select jsonb_array_length(public.study_report('{"sample":"descriptive"}','starting',array['hero'],
  array['hands','vpip','pfr','rfi','three_bet','net','bb100','wtsd'])->'rows');
\echo Filtered starting classes
select jsonb_array_length(public.study_report('{"sample":"descriptive","currency":"CAD","position":"BTN","tableSize":"3"}','starting',array['hero'],
  array['hands','vpip','pfr','rfi','three_bet','net','bb100','wtsd'])->'rows');
\echo Compare hero and two sampled players
select jsonb_array_length(public.study_report('{"sample":"descriptive"}','player',
  array['hero',(select id::text from actors where i=2),(select id::text from actors where i=3)],
  array['hands','vpip','pfr','three_bet','four_bet','af','afq','rfi','cold_call','steal_attempt','wtsd','cbet_flop'])->'rows');
\echo Search the player directory
select count(*) from public.study_players('{"sample":"descriptive"}','Synthetic','','hands',0);
\echo Page through known AQs hands
select count(*) from public.study_hands('{"starting":"AQs"}','hero',0);
\echo Overview hand report, 10000 hero hands across two currencies
select jsonb_array_length(public.finance_hand_report('{"sample":"descriptive","mode":"cash"}','source','item','money')->'series');
\echo Grouped hand report and BB series
select jsonb_array_length(public.finance_hand_report('{"sample":"descriptive","unit":"CAD:2"}','table','week','bb')->'series');
\echo Session report and calendar, 100 ledgers
select public.finance_session_report('{"calendar":"2026-12"}','venue','day',0)#>>'{totals,net}';
\echo Session detail
select public.finance_session_detail('96300000-0000-4000-8000-000000000001','UTC',0)#>>'{session,net}';
\echo Financial hand drill-down
select count(*) from public.finance_hand_rows('{"sample":"descriptive","unit":"CAD:2","reconciled":"true"}',0,25);
\endif
\timing off
rollback;
