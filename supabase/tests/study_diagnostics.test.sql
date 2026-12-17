begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email) values
 ('a9100000-0000-4000-8000-000000000001','study-owner@example.test'),
 ('a9100000-0000-4000-8000-000000000002','study-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','a9100000-0000-4000-8000-000000000001',true);
insert into public.player_identities(id,namespace,source_key) values
 ('a9110000-0000-4000-8000-000000000001','manual','test:hero');
create temp table diagnosed as select i,gen_random_uuid() hand,gen_random_uuid() rev from generate_series(1,4) i;
insert into public.hands(id,namespace,idempotency_key,mode)
 select hand,'manual','diagnostic:'||i,'cash' from diagnosed;
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind)
 select rev,hand,'manual','cash',1,'complete','manual',2,('2026-01-01'::date+i)::timestamptz,1,
 case when i=1 then 'CAD' else 'USD' end,2,50,100 from diagnosed;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
 select rev,2,1,'a9110000-0000-4000-8000-000000000001',true,'BTN_SB' from diagnosed;
update public.hand_revisions set sealed=true;
update public.hands h set active_revision_id=d.rev from diagnosed d where h.id=d.hand;
insert into public.calculation_versions(calculation_key,version,metadata) values
 ('core_statistics','core-nlhe-1','{}'),('core_statistics','advanced-nlhe-1','{}');
insert into public.metric_revision_runs(revision_id,calculation_version_id,status)
 select d.rev,v.id,'ready' from diagnosed d cross join public.calculation_versions v where d.i<>4;
insert into public.metric_evidence(revision_id,seat_index,player_id,calculation_version_id,metric_key,opportunity_key,eligibility,
 numerator,denominator,opportunities,supporting_sequences,coverage)
 select d.rev,1,'a9110000-0000-4000-8000-000000000001',v.id,m,'player-hand','eligible',
 case m when 'net' then d.i*100 when 'rfi' then 1 else d.i%2 end,1,1,'{}','complete_manual'
 from diagnosed d cross join public.calculation_versions v cross join unnest(array['net','vpip','rfi']) m
 where d.i<>4 and ((m='rfi')=(v.version='advanced-nlhe-1'));
create function pg_temp.sample(f jsonb default '{"join":"and","nodes":[]}',p text default 'descriptive') returns jsonb language sql as $$
 select jsonb_build_object('version',1,'population',p,'filter',f)
$$;
create function pg_temp.config() returns jsonb language sql as $$
 select jsonb_build_object('version',1,'category','preflop','a',pg_temp.sample(),'b',pg_temp.sample(p=>'representative'),
   'opportunities',100,'sessions',12,'coverageBp',8500,'materialBp',500,'breakdown','month')
$$;
create temp table results as select public.study_diagnostics(pg_temp.sample(),pg_temp.sample(p=>'representative'),array['vpip','rfi']) content;
select is((select content->>'overlap' from results),'4','shared hand revisions have an explicit overlap');
select is((select content#>>'{samples,a,hands}' from results),'4','cash active population is counted once');
select is((select content#>>'{samples,a,selective}' from results),'4','non-representative observations are disclosed');
select is((select x->'value'->>'d' from results,jsonb_array_elements(content->'rates') x where x->>'sample'='a' and x->>'key'='vpip'),'3','eligible hand opportunities are tallied');
select is((select x->'value'->>'d' from results,jsonb_array_elements(content->'rates') x where x->>'sample'='b' and x->>'key'='vpip'),'0','representative rates exclude manual hands');
select is((select x->'value'->>'pending' from results,jsonb_array_elements(content->'rates') x where x->>'sample'='a' and x->>'key'='rfi'),'1','pending advanced evidence is counted separately');
select is((select x->'value'->>'n' from results,jsonb_array_elements(content->'rates') x where x->>'sample'='a' and x->>'key'='rfi'),'3','registered advanced rate reuses eligible RFI evidence');
select is((select x->>'actual' from results,jsonb_array_elements(content->'financial') x where x->>'sample'='a' and x->>'unit'='CAD:2'),'100','CAD is reconciled independently');
select is((select x->>'actual' from results,jsonb_array_elements(content->'financial') x where x->>'sample'='a' and x->>'unit'='USD:2'),'500','USD is reconciled independently');
select is((select content#>>'{quality,a,missing_cards}' from results),'4','data quality follows the same population');
select is(public.analysis_report(jsonb_build_object('version',1,'sample',pg_temp.sample(),'groups','[]'::jsonb,'metrics','["vpip"]'::jsonb),0,8,
 '{"metric":"vpip","bucket":"negative"}',true)->>'total','1','negative replay queue uses the denominator minus positives');
select throws_ok($$select public.study_diagnostics(pg_temp.sample(),null,array['net); drop table public.hands'])$$,'22023',null,'arbitrary metric is rejected');
insert into public.study_collections(name,category,notes) values('Post-session review','Position','Original collection note');
select public.study_save_diagnostic('vpip',pg_temp.config(),repeat('a',32));
update public.study_diagnostic_reviews set notes='Review the sample',status='reviewed',collection_id=(select id from public.study_collections);
select is(public.study_save_diagnostic('vpip',pg_temp.config(),repeat('b',32)),(select id from public.study_diagnostic_reviews),'saving the same definition is idempotent');
select is((select notes from public.study_diagnostic_reviews),'Review the sample','reopening a report preserves notes');
insert into public.study_collection_hands(collection_id,hand_id) select c.id,d.hand from public.study_collections c cross join diagnosed d where d.i=1;
select is(public.archive_snapshot(false)#>>'{study_diagnostic_reviews,0,notes}','Review the sample','archive includes user-controlled review notes');
select is(jsonb_array_length(public.archive_snapshot(false)->'study_collection_hands'),1,'archive includes collection hand links');
create function pg_temp.historical(p_bucket text default 'denominator',p_scope jsonb default '{"sample":"descriptive"}',
 p_sort text default 'recent',p_review text default 'all',p_limit integer default 12) returns jsonb language sql as $$
 select public.historical_study_queue('core-nlhe-1',p_scope,'vpip',p_bucket,p_sort,p_review,0,p_limit)
$$;
create temp table historical_before as select pg_temp.historical() data;
select is((select data->>'total' from historical_before),'3','historical queue counts distinct completed hands');
select is(pg_temp.historical('misses')->>'total','1','eligible misses are retained');
select is(pg_temp.historical('numerator')->>'total','2','eligible successes are retained');
select is(jsonb_array_length((select data->'financial' from historical_before)),2,'financial coverage separates currencies');
select is(pg_temp.historical(p_scope=>'{"sample":"descriptive","scopeUnit":"USD:2"}',p_sort=>'wins')#>>'{rows,0,net}','300','financial sorting uses exact net values');
select is(pg_temp.historical(p_scope=>'{"sample":"descriptive","capacity":"6"}')->>'total','0','table capacity scopes decisions');
select is(pg_temp.historical(p_limit=>1)->>'fingerprint',(select data->>'fingerprint' from historical_before),'pagination preserves evidence identity');
insert into public.hand_study_reviews(hand_id,revision_id) select hand,rev from diagnosed where i=1;
select is(pg_temp.historical(p_review=>'reviewed')->>'reviewed','1','reviewed filters use the active revision');
select is(pg_temp.historical(p_review=>'remaining')->>'total','2','remaining is the unreviewed count');
select is(pg_temp.historical()->>'fingerprint',(select data->>'fingerprint' from historical_before),'marking reviewed does not stale the evidence');
create temp table private_keys as select c.id collection,d.hand from public.study_collections c cross join diagnosed d where d.i=1;
select set_config('request.jwt.claim.sub','a9100000-0000-4000-8000-000000000002',true);
select is(pg_temp.historical(p_scope=>'{"player":"all","sample":"descriptive"}')->>'total','0','foreign queue evidence remains tenant isolated');
select is((select count(*) from public.study_collections),0::bigint,'RLS hides another owner’s collections');
select is((select count(*) from public.study_diagnostic_reviews),0::bigint,'RLS hides another owner’s review notes');
select is((select count(*) from public.study_collection_hands),0::bigint,'RLS hides another owner’s hand links');
select is(public.study_diagnostics(pg_temp.sample(),null,array['rfi'])->'samples','{}'::jsonb,'cross-owner diagnostic evidence is unavailable');
select throws_ok($$insert into public.study_collection_hands(collection_id,hand_id) select collection,hand from private_keys$$,
  '23503',null,'another owner cannot attach hidden hands or collections');
select set_config('request.jwt.claim.sub','a9100000-0000-4000-8000-000000000001',true);
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,previous_revision_id,status,origin,capacity,currency,minor_scale)
 select 'a9130000-0000-4000-8000-000000000001',hand,'manual','cash',2,rev,'complete','manual',2,'CAD',2 from diagnosed where i=1;
update public.hand_revisions set sealed=true where id='a9130000-0000-4000-8000-000000000001';
update public.hands set active_revision_id='a9130000-0000-4000-8000-000000000001' where id=(select hand from diagnosed where i=1);
select isnt(pg_temp.historical()->>'fingerprint',(select data->>'fingerprint' from historical_before),'off-page revised evidence stales saved topics');
select is(pg_temp.historical()->>'reviewed','0','a new active revision needs its own review');
select is(public.study_diagnostics(pg_temp.sample(),null,array['vpip'])#>>'{rates,0,value,d}','2','correction excludes old active evidence');
select is(public.study_diagnostics(pg_temp.sample(),null,'{}')#>>'{library_quality,superseded_evidence}','1','stale evidence is disclosed as superseded');
select public.delete_hand_library_hand(hand,rev) from diagnosed where i=2;
select is(public.study_diagnostics(pg_temp.sample(),null,array['vpip'])#>>'{samples,a,hands}','3','deleted hands leave diagnostics');
select * from finish();
rollback;
