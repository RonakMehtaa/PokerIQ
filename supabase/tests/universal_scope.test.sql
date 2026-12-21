begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email) values
 ('99127000-0000-4000-8000-000000000001','m127-owner@example.test'),
 ('99127000-0000-4000-8000-000000000002','m127-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','99127000-0000-4000-8000-000000000001',true);
insert into public.player_identities(id,namespace,source_key,alias)
values('99127010-0000-4000-8000-000000000001','manual','scope-test','Hero');
insert into public.hero_mappings(namespace,player_id)
values('manual','99127010-0000-4000-8000-000000000001');
insert into public.sessions(id,namespace,mode,hero_player_id,label,started_at,ended_at,currency,minor_scale)
values
 ('99127020-0000-4000-8000-000000000001','manual','cash','99127010-0000-4000-8000-000000000001','Midnight','2026-02-01T22:00:00Z','2026-02-02T01:00:00Z','USD',2),
 ('99127020-0000-4000-8000-000000000002','manual','cash','99127010-0000-4000-8000-000000000001','Overlapping table','2026-02-01T23:00:00Z','2026-02-02T02:00:00Z','CAD',2),
 ('99127020-0000-4000-8000-000000000003','manual','cash','99127010-0000-4000-8000-000000000001','Undated',null,null,'USD',2);
create temp table sample as select i,gen_random_uuid() hand,gen_random_uuid() rev from generate_series(1,6) i;
insert into public.hands(id,namespace,idempotency_key,mode)
 select hand,'manual','m127:'||i,'cash' from sample;
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind)
 select rev,hand,'manual','cash',1,case when i=6 then 'partial'::public.poker_hand_status else 'complete' end,
 'manual',case when i=4 then 2 else 6 end,
 (array['2026-02-01T23:59:59.9999Z','2026-02-02T00:00:00Z','2026-02-02T00:10:00Z','2026-02-02T00:12:00Z',null,'2026-02-02T01:00:00Z'])[i]::timestamptz,
 1,case when i in (3,4) then 'CAD' else 'USD' end,2,50,100 from sample;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
 select rev,case when i=4 then 2 else 6 end,1,'99127010-0000-4000-8000-000000000001',true,'BTN' from sample;
update public.hand_revisions set sealed=true;
update public.hands h set active_revision_id=s.rev from sample s where s.hand=h.id;
insert into public.session_hand_memberships(session_id,hand_id,hero_player_id,namespace,mode,manual_override)
 select ('99127020-0000-4000-8000-00000000000'||case when i<=2 then 1 when i<=4 then 2 else 3 end)::uuid,
 hand,'99127010-0000-4000-8000-000000000001','manual','cash',true from sample;
insert into public.calculation_versions(calculation_key,version,metadata) values('core_statistics','core-nlhe-1','{}');
insert into public.metric_revision_runs(revision_id,calculation_version_id,status)
 select s.rev,v.id,'ready' from sample s cross join public.calculation_versions v where i<=4;
insert into public.metric_evidence(revision_id,seat_index,player_id,calculation_version_id,metric_key,opportunity_key,eligibility,numerator,denominator,opportunities,supporting_sequences,coverage)
 select s.rev,1,'99127010-0000-4000-8000-000000000001',v.id,k.key,'player-hand','eligible',
 case when k.key='net' then i*100 when i=1 then 1 else 0 end,
 case when k.key='vpip' and i=2 then 3 else 1 end,1,'{}','complete_manual'
 from sample s cross join public.calculation_versions v cross join (values ('net'),('vpip')) k(key) where i<=4;

create function pg_temp.plan_sample(ids jsonb) returns jsonb language sql as $$
select jsonb_build_object('version',1,'population','descriptive','filter',jsonb_build_object('join','and','nodes',
 jsonb_build_array(jsonb_build_object('field','session_id','op','in','values',ids))))
$$;
create function pg_temp.plan(a jsonb,b jsonb default null) returns jsonb language sql as $$
select public.analysis_report(jsonb_strip_nulls(jsonb_build_object('version',1,'metrics','["hands","vpip","net","bb100"]'::jsonb,
 'groups','[]'::jsonb,'template','situation','contexts',true,'sample',a,'compare',b)),0,1)
$$;
select is(public.poker_latest_analytical_session(),'99127020-0000-4000-8000-000000000002'::uuid,'latest completed session uses end time and ignores undated groups');
select is((select count(*) from public.statistics_population('core-nlhe-1','{"sessions":"99127020-0000-4000-8000-000000000001,99127020-0000-4000-8000-000000000002"}')),4::bigint,'two distinct memberships span midnight and preserve overlapping tables');
select is((select count(*) from public.statistics_population('core-nlhe-1','{"from":"2026-02-02T00:00:00Z","through":"2026-02-03T00:00:00Z","undated":"include"}')),5::bigint,'calendar boundary is inclusive and an explicit option includes undated records');
select is((select count(*) from public.statistics_population('core-nlhe-1','{"sessionScope":"latest","capacity":"2"}')),1::bigint,'latest session and capacity intersect');
select is(public.poker_analytical_sessions('{"session":"99127020-0000-4000-8000-000000000001"}','recent',0)#>>'{rows,0,net}','300','session list uses scoped reconciled net');
select is(public.poker_analytical_sessions('{"session":"99127020-0000-4000-8000-000000000003"}','recent',0)->>'observed','2','undated manually assigned hands stay in session history');
create temp table disjoint as select pg_temp.plan(pg_temp.plan_sample('["99127020-0000-4000-8000-000000000001"]'),pg_temp.plan_sample('["99127020-0000-4000-8000-000000000002"]')) r;
select is((select r->>'overlap' from disjoint),'0','overlapping clock times do not make session membership overlap');
select is((select value->>'d' from disjoint,jsonb_array_elements(r#>'{summaries,a}') value where value->>'metric'='vpip'),'4','comparison preserves actual weighted denominators');
select is((select count(*) from disjoint,jsonb_array_elements(r->'contexts') value where value->>'dim'='table size' and value->>'sample'='b'),2::bigint,'sample context sees differing table sizes');
select is(
 (select r->'summaries' from disjoint),
 public.analysis_report(jsonb_build_object('version',1,'metrics','["hands","vpip","net","bb100"]'::jsonb,
  'groups','[]'::jsonb,'template','situation',
  'sample',pg_temp.plan_sample('["99127020-0000-4000-8000-000000000001"]'),
  'compare',pg_temp.plan_sample('["99127020-0000-4000-8000-000000000002"]')),0,1)->'summaries',
 'compact comparison matches existing report membership and exact tallies');
select is(pg_temp.plan(pg_temp.plan_sample('["99127020-0000-4000-8000-000000000001","99127020-0000-4000-8000-000000000002"]'),pg_temp.plan_sample('["99127020-0000-4000-8000-000000000002"]'))->>'overlap','2','shared active hands are counted once in overlap');
select is(pg_temp.plan(pg_temp.plan_sample('["99127020-0000-4000-8000-000000000003"]'))->>'count_a','1','analytical comparison excludes partial hands but accepts undated membership');
create temp table assessment as select public.poker_assessment_evidence(
 pg_temp.plan_sample('["99127020-0000-4000-8000-000000000001","99127020-0000-4000-8000-000000000002"]'),
 pg_temp.plan_sample('["99127020-0000-4000-8000-000000000002"]')) r;
select is((select r->>'overlap' from assessment),'2','assessment detects overlap on current active revisions');
select is((select value->>'d' from assessment,jsonb_array_elements(r->'rates') value
 where value->>'dimension'='overall' and value->>'side'='a' and value->>'metric'='vpip'),'6','assessment preserves weighted opportunities across selected sessions');
select is((select value->>'net' from assessment,jsonb_array_elements(r->'financial') value
 where value->>'dimension'='overall' and value->>'side'='a' and value->>'unit'='CAD:2'),'700','assessment separates financial units');
select is((select count(*) from jsonb_array_elements(public.poker_assessment_evidence('{"version":1,"population":"representative","filter":{"join":"and","nodes":[]}}')->'rates')),0::bigint,'selectively recorded histories do not become representative rates');
select is(public.poker_assessment_evidence(pg_temp.plan_sample('["99127020-0000-4000-8000-000000000003"]'))#>>'{samples,a,pending}','1','pending active revision is not a zero rate');
insert into public.hand_revisions(id,hand_id,previous_revision_id,namespace,mode,revision_no,status,origin,capacity,occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind)
 select '99127099-0000-4000-8000-000000000001',hand,rev,'manual','cash',2,'complete','manual',6,'2026-02-01T23:59:59.9999Z',
 1,'USD',2,50,100 from sample where i=1;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
values('99127099-0000-4000-8000-000000000001',6,1,'99127010-0000-4000-8000-000000000001',true,'BTN');
update public.hand_revisions set sealed=true where id='99127099-0000-4000-8000-000000000001';
update public.hands set active_revision_id='99127099-0000-4000-8000-000000000001' where id=(select hand from sample where i=1);
select is((select value->>'net' from jsonb_array_elements(public.poker_assessment_evidence(pg_temp.plan_sample('["99127020-0000-4000-8000-000000000001"]'))->'financial') value
 where value->>'dimension'='overall'),'200','assessment stops using prior financial evidence immediately after an edit');
delete from public.hands where id=(select hand from sample where i=2);
select is(jsonb_array_length(public.poker_assessment_evidence(pg_temp.plan_sample('["99127020-0000-4000-8000-000000000001"]'))->'financial'),0,'deleted hands leave the assessment');
select set_config('request.jwt.claim.sub','99127000-0000-4000-8000-000000000002',true);
select is(public.poker_analytical_sessions('{}','recent',0)->>'observed','0','another account cannot read session analytics');
select is(pg_temp.plan(pg_temp.plan_sample('["99127020-0000-4000-8000-000000000001"]'))->>'count_a','0','another account cannot reuse session identities');
select is(public.poker_assessment_evidence(pg_temp.plan_sample('["99127020-0000-4000-8000-000000000001"]'))->'samples','{}'::jsonb,'assessment cannot read another owner’s sessions');
select * from finish();
rollback;
