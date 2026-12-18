begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email) values
 ('99100000-0000-4000-8000-000000000001','explorer-owner@example.test'),
 ('99100000-0000-4000-8000-000000000002','explorer-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','99100000-0000-4000-8000-000000000001',true);
insert into public.player_identities(id,namespace,source_key,alias) values
('99110000-0000-4000-8000-000000000001','manual','test:hero','Hero'),
('99110000-0000-4000-8000-000000000002','manual','test:opp','Opponent');
create temp table explorer_sample as select i,gen_random_uuid() hand,gen_random_uuid() rev from generate_series(1,104) i;
insert into public.hands(id,namespace,idempotency_key,mode)
select hand,'manual','explorer:'||i,'cash' from explorer_sample;
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind,button_seat)
select rev,hand,'manual','cash',1,case when i=104 then 'partial'::public.poker_hand_status else 'complete' end,'manual',2,
 (case when i<=10 then '2026-01-30 23:59:59.9999Z' else '2026-01-31 00:00:00Z' end)::timestamptz,1,
 case when i<=100 then 'USD' else 'CAD' end,2,50,100,1 from explorer_sample;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position,starting_stack)
select rev,2,seat,('99110000-0000-4000-8000-'||lpad(seat::text,12,'0'))::uuid,true,
 case when seat=2 then 'BB' when i<=10 then 'BTN' when i<=100 then 'CO' end,case when seat=1 then 10000 else 9000 end
from explorer_sample cross join generate_series(1,2) seat;
insert into public.hand_events(revision_id,sequence,street,kind,seat_index,forced_bet,contributed,runout)
select rev,e.sequence,e.street::public.poker_street,e.kind::public.poker_event_kind,e.seat,e.forced::public.poker_forced_bet,e.contributed,e.runout
from explorer_sample cross join (values (0,'preflop','post',1,'small_blind',50,null::int),
 (1,'preflop','post',2,'big_blind',100,null),(2,'preflop','call',1,null,50,null),(3,'preflop','check',2,null,null,null),
 (4,'flop','deal',null,null,null,0),(5,'flop','check',1,null,null,null),
 (6,'flop','bet',2,null,100,null),(7,'flop','call',1,null,100,null),
 (8,'turn','deal',null,null,null,0),(9,'river','deal',null,null,null,0)) e(sequence,street,kind,seat,forced,contributed,runout)
where i in (1,2) and not (i=2 and e.sequence=3);
insert into public.observed_cards(revision_id,seat_index,runout,slot,card,visibility)
select rev,c.seat,c.runout,c.slot,c.card,'known'
from explorer_sample cross join (values (1,null::int,1,'Ah'),(1,null,2,'Kh'),(null,0,1,'2s'),(null,0,2,'3s'),
(null,0,3,'4s'),(null,0,4,'8d'),(null,0,5,'9h')) c(seat,runout,slot,card) where i=1;
update public.hand_revisions set sealed=true where id in(select rev from explorer_sample);
update public.hands h set active_revision_id=s.rev from explorer_sample s where h.id=s.hand;
insert into public.calculation_versions(calculation_key,version,metadata) values('core_statistics','core-nlhe-1','{}');
insert into public.metric_revision_runs(revision_id,calculation_version_id,status)
select rev,v.id,'ready' from explorer_sample cross join public.calculation_versions v where i<=102;
insert into public.metric_evidence(revision_id,seat_index,player_id,calculation_version_id,metric_key,opportunity_key,eligibility,numerator,
 denominator,opportunities,supporting_sequences,coverage)
select s.rev,1,'99110000-0000-4000-8000-000000000001',v.id,key,'player-hand','eligible',
 case when key='net' then case when i<=10 then 100 when i<=100 then -10 else 250 end
      when i<=5 or i between 11 and 28 then 1 else 0 end,1,1,'{}','complete_manual'
from explorer_sample s cross join public.calculation_versions v cross join unnest(array['net','vpip']) key where i<=102;
-- Give the planner the fixture distribution on a fresh database without autovacuum.
reset role;
analyze public.hands, public.hand_revisions, public.hand_seats, public.hand_events,
  public.observed_cards, public.calculation_versions, public.metric_revision_runs, public.metric_evidence;
set local role authenticated;
create function pg_temp.sample(f jsonb default '{"join":"and","nodes":[]}',p text default 'descriptive') returns jsonb language sql as $$
 select jsonb_build_object('version',1,'population',p,'filter',f)
$$;
create function pg_temp.config(s jsonb default pg_temp.sample(),g jsonb default '["position"]',b jsonb default null)
returns jsonb language sql as $$
select jsonb_strip_nulls(jsonb_build_object('version',1,'groups',g,'metrics','["hands","vpip","net","bb100","covered_adjustment"]'::jsonb,'sample',s,'compare',b))
$$;
create function pg_temp.filter(n jsonb,p text default 'and') returns jsonb language sql as $$
select jsonb_build_object('join',p,'nodes',n)
$$;
create function pg_temp.count_for(n jsonb,p text default 'and') returns text language sql as $$
select public.analysis_report(pg_temp.config(pg_temp.sample(pg_temp.filter(n,p)),'[]'),0,1)->>'count_a'
$$;
select is(public.analysis_report(pg_temp.config(),0,1)->>'count_a','103','only completed active hands');
select is(pg_temp.count_for('[{"field":"source","op":"eq","values":["manual"]},{"field":"position","op":"eq","values":["BTN"]}]'),'10','AND with position');
select is(pg_temp.count_for('[{"field":"position","op":"eq","values":["BTN"]},{"field":"currency","op":"eq","values":["CAD"]}]','or'),'13','OR');
select is(pg_temp.count_for('[{"join":"or","nodes":[{"field":"position","op":"eq","values":["BTN"]},{"field":"currency","op":"eq","values":["CAD"]}]},{"field":"currency","op":"ne","values":["CAD"]}]'),'10','nested groups');
select is(pg_temp.count_for('[{"field":"position","op":"not_in","values":["BTN"]}]'),'90','unknown does not match non-button');
select is(pg_temp.count_for('[{"join":"and","not":true,"nodes":[{"field":"position","op":"eq","values":["BTN"]}]}]'),'90','NOT preserves unknown');
select is(pg_temp.count_for('[{"field":"position","op":"unknown","values":[]}]'),'3','explicit unknown');
select is(pg_temp.count_for('[{"field":"occurred_at","op":"range","values":["2026-01-30","2026-01-30"]}]'),'10','inclusive UTC day');
select is(pg_temp.count_for('[{"field":"net","op":"gt","unit":"USD:2","values":["0"]}]'),'10','cash filters scoped to explicit unit');
select is(pg_temp.count_for('[{"field":"starting","op":"eq","values":["AKs"]}]'),'1','starting-hand class');
select is(pg_temp.count_for('[{"field":"texture","op":"eq","values":["monotone"]},{"field":"turn_suits","op":"eq","values":["d"]}]'),'1','street-specific texture');
select is(public.analysis_board(array['As','2s','3s','4s','5s'],5)->>'category','straight flush','wheel on completed board');
select is(public.analysis_board(array['As','2s','3s',null,'5s'],4)->>'pairing',null,'unknown turn cannot produce a texture');
select is(pg_temp.count_for('[{"field":"effective","op":"range","values":["90","90"]}]'),'103','heads-up effective stack is the smaller known stack');
select is(pg_temp.count_for('[{"field":"e:vpip","op":"eq","values":["positive"]}]'),'23','historical preflop evidence');
select is(pg_temp.count_for('[{"field":"street_action","op":"eq","values":["flop:call"]}]'),'1','confirmed street-specific occurrences');
select is(pg_temp.count_for('[{"sequence":[{"street":"flop","actor":"hero","action":"check"},{"street":"flop","actor":"opponent","action":"bet"},{"street":"flop","actor":"hero","action":"call"}],"consecutive":true}]'),'1','unknown intervening actions cannot satisfy sequence');
select is(pg_temp.count_for('[{"field":"adjustment_status","op":"eq","values":["ordinary"]}]'),'103','ordinary hands have no covered all-in stats');
create temp table explorer_report as select public.analysis_report(pg_temp.config(),0,24) result;
select is((select result#>>'{summaries,a,1,n}' from explorer_report),'23','weighted aggregate counts 23 positive observations');
select is((select result#>>'{summaries,a,1,d}' from explorer_report),'102','eligible opportunities count extra CAD evidence');
select is((select m->>'d' from explorer_report cross join lateral jsonb_array_elements(result->'groups') g
  cross join lateral jsonb_array_elements(g->'metrics') m where g->>'g1'='BTN' and m->>'metric'='vpip'),'10','group A ten opportunities');
select is((select m->>'n' from explorer_report cross join lateral jsonb_array_elements(result->'groups') g
  cross join lateral jsonb_array_elements(g->'metrics') m where g->>'g1'='BTN' and m->>'metric'='vpip'),'5','group A five observed');
select is((select m->>'d' from explorer_report cross join lateral jsonb_array_elements(result->'groups') g
  cross join lateral jsonb_array_elements(g->'metrics') m where g->>'g1'='CO' and m->>'metric'='vpip'),'90','group B ninety opportunities');
select is((select m->>'n' from explorer_report cross join lateral jsonb_array_elements(result->'groups') g
  cross join lateral jsonb_array_elements(g->'metrics') m where g->>'g1'='CO' and m->>'metric'='vpip'),'18','group B eighteen observed');
select is((select (m->>'n')::numeric/(m->>'d')::numeric from jsonb_array_elements(public.analysis_report(
  pg_temp.config(pg_temp.sample(pg_temp.filter('[{"field":"currency","op":"eq","values":["USD"]}]'))),0,1)#>'{summaries,a}') m
  where m->>'metric'='vpip'),0.23::numeric,'combined sample rate is exactly 23%');
select is((select m->>'n' from explorer_report cross join lateral jsonb_array_elements(result#>'{summaries,a}') m
  where m->>'metric'='net' and m->>'unit'='USD:2'),'100','grouped financial totals reconcile');
select is(public.analysis_report(pg_temp.config(pg_temp.sample(p=>'representative')),0,1)#>>'{summaries,a,1,qualified}','0','representative rates exclude manual evidence');
select is((select result->>'selective_a' from explorer_report),'103','selective cohort disclosed');
select is(public.analysis_report(pg_temp.config(pg_temp.sample(), '[]',pg_temp.sample(pg_temp.filter('[{"field":"position","op":"eq","values":["BTN"]}]'))),0,1)->>'overlap','10','comparison uses same snapshot with overlapping hands');
select is(public.analysis_report(pg_temp.config(),0,2,'{"metric":"vpip","bucket":"numerator","unit":"rate"}',true)->>'total','23','numerator queue agrees with metric');
select is(public.analysis_report(pg_temp.config(),0,2,'{"metric":"vpip","bucket":"pending","unit":"rate"}',true)->>'total','1','pending queue reports missing evidence');
select is((select jsonb_array_length(result->'rows') from explorer_report),24,'result page is bounded');
select throws_ok($$select public.analysis_report(pg_temp.config(pg_temp.sample(pg_temp.filter('[{"field":"notes); DROP TABLE public.hands; --","op":"known","values":[]}]'))))$$,
 '22023',null,'arbitrary fields are rejected');
select throws_ok($$select public.analysis_report(pg_temp.config(pg_temp.sample(pg_temp.filter('[{"join":"and","nodes":[{"join":"and","nodes":[{"join":"and","nodes":[{"field":"net","op":"known","values":[]}]}]}]}]'))))$$,
 '22023',null,'query depth is bounded');
insert into public.saved_report_definitions(id,name,definition_version,definition) values
('99150000-0000-4000-8000-000000000001','Explorer acceptance config',1,pg_temp.config());
select is((select count(*) from public.saved_report_definitions),1::bigint,'owner can save a configuration');
select is((select public.archive_snapshot(false)#>>'{saved_report_definitions,0,name}'),'Explorer acceptance config','archive includes saved definition');
create temp table ready_template as
select public.analysis_report(pg_temp.config(g=>'["preflop_action"]')||'{"template":"preflop-action"}',0,2) report;
select is((select report->>'count_a' from ready_template),'103','ready reports keep completed active membership');
select is((select sum((value->>'hands')::bigint) from ready_template,jsonb_array_elements(report->'groups') value),103::numeric,'exclusive preflop groups reconcile with the observed sample');
select is((select m->>'n' from ready_template,jsonb_array_elements(report#>'{summaries,a}') m
  where m->>'metric'='net' and m->>'unit'='USD:2'),'100','ready financial totals remain exact by currency');
select is((select count(*) from ready_template,jsonb_array_elements(report#>'{summaries,a}') m
  where m->>'metric'='bb100' and (m->>'qualified')::int>0),2::bigint,'ready BB totals keep cash currencies separate');
create temp table profit_paths as
select public.analysis_report(config||'{"template":"situation","summaryProjection":true}',0,1) compact,
       public.analysis_report(config||'{"template":"preflop-action"}',0,1) full_report
from (select pg_temp.config(g=>'["preflop_action"]')||'{"metrics":["hands","net","bb100"]}'::jsonb config) c;
select is((select compact->>'count_a' from profit_paths),'103','optimized profitability preserves complete scope');
select is((select compact#>'{summaries,a}' from profit_paths),(select full_report#>'{summaries,a}' from profit_paths),'optimized profitability and Explorer projections agree exactly');
select is((select compact->'groups' from profit_paths),(select full_report->'groups' from profit_paths),'optimized grouping preserves all primary action totals');
select is(public.ready_report_facts(null,'{"_evidence":{"four_bet":{"n":"1"},"three_bet":{"n":"1"},"rfi":{"n":"1"}}}') ->>'preflop_action',
 'four_bet','overlapping actions resolve to one documented primary group');
select is(public.ready_report_facts(null,'{"core_state":"ready","advanced_state":"pending","_evidence":{"vpip":{"n":"1"}}}') ->>'preflop_action',
 'pending','incomplete evidence does not become an other action');
select is(public.ready_report_facts(null,'{"_evidence":{"bb_call_steal":{"n":"1"}},"pot_bb":25,"spr":"4.84"}')->>'blind_response',
 'call','blind response uses existing steal evidence');
select is(public.ready_report_facts(null,'{"pot_bb":25,"spr":"4.84"}')->>'pot_size','25to50','pot band boundary is exclusive');
select is(public.ready_report_facts(null,'{"pot_bb":25,"spr":"4.84"}')->>'spr_band','2to5','SPR has its own earlier decision-context band');
select set_config('request.jwt.claim.sub','99100000-0000-4000-8000-000000000002',true);
select is(public.analysis_report(pg_temp.config(g=>'["pot_size"]')||'{"template":"stack-depth"}',0,1)->>'count_a','0','ready reports cannot return a foreign account’s holdings');
select is(public.analysis_report(pg_temp.config(),0,1)->>'count_a','0','other owner cannot read matching hands');
select is((select count(*) from public.saved_report_definitions),0::bigint,'other owner cannot see saved definition');
with changed as (delete from public.saved_report_definitions where id='99150000-0000-4000-8000-000000000001' returning 1) select is((select count(*) from changed),0::bigint,'other owner cannot delete saved configuration');
select set_config('request.jwt.claim.sub','99100000-0000-4000-8000-000000000001',true);
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,previous_revision_id,status,origin,capacity,currency,minor_scale)
 select '99130000-0000-4000-8000-000000000001',hand,'manual','cash',2,rev,'complete','manual',2,'USD',2 from explorer_sample where i=1;
update public.hand_revisions set sealed=true where id='99130000-0000-4000-8000-000000000001';
update public.hands set active_revision_id='99130000-0000-4000-8000-000000000001' where id=(select hand from explorer_sample where i=1);
select is(public.analysis_report(pg_temp.config(),0,1,'{"metric":"vpip","bucket":"numerator","unit":"rate"}',true)->>'total','22','old evidence stops contributing after a revision');
select public.delete_hand_library_hand(hand,rev) from explorer_sample where i=2;
select is(public.analysis_report(pg_temp.config(),0,1)->>'count_a','102','deletion removes the logical hand');
select * from finish();
rollback;
