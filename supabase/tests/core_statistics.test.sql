begin;
create extension if not exists pgtap with schema extensions;
select plan(68);
select is(public.poker_recorded_clock('2026/01/14 19:00:00'),timestamp '2026-01-14 19:00:00','Export clock works without a timezone');
select is(public.poker_recorded_clock('2026/01/14 19:00:00 -0500'),timestamp '2026-01-14 19:00:00','Explicit offset does not shift the recorded clock');
select is(public.poker_recorded_clock('2026/02/30 19:00:00'),null,'Invalid export date stays unknown');
select is(public.poker_recorded_clock('2026/01/14 24:00:00'),null,'Invalid export time stays unknown');
insert into auth.users(id,email) values
('71000000-0000-4000-8000-000000000001','stats-owner@example.test'),
('71000000-0000-4000-8000-000000000002','stats-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
insert into public.player_identities(id,namespace,source_key)
 values('73000000-0000-4000-8000-000000000001','pokeriq','hero');
create function pg_temp.stats_walk(rev uuid,previous uuid,version integer)
returns void language plpgsql as $$
begin
  insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,previous_revision_id,status,origin,capacity,
    occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind,source_record_id)
  values(rev,'72000000-0000-4000-8000-000000000001','pokeriq','cash',version,previous,'complete','import',2,
    '2026-01-14T20:00:00Z',2,'CAD',2,50,100,'74000000-0000-4000-8000-000000000001');
  insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
    values(rev,2,2,'73000000-0000-4000-8000-000000000001',true,'BB');
  if version=2 then
    insert into public.hand_events(revision_id,sequence,street,kind,seat_index,contributed)
      values(rev,12,'flop','call',2,200),(rev,16,'turn','fold',2,null);
  end if;
  update public.hand_revisions set sealed=true where id=rev;
  update public.hands set active_revision_id=rev where id='72000000-0000-4000-8000-000000000001';
end;
$$;
insert into public.hands(id,namespace,native_hand_id,idempotency_key,mode)
 values('72000000-0000-4000-8000-000000000001','pokeriq','walk','walk','cash');
insert into public.source_artifacts(id,content_sha256,original_bytes)
 values('75000000-0000-4000-8000-000000000001',encode(sha256(convert_to('walk','UTF8')),'hex'),convert_to('walk','UTF8'));
insert into public.source_records(id,artifact_id,hand_id,record_key,record_sha256,parser,parser_version,status)
 values('74000000-0000-4000-8000-000000000001','75000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001',
    'walk',encode(sha256(convert_to('walk','UTF8')),'hex'),'synthetic','1','accepted');
select pg_temp.stats_walk('76000000-0000-4000-8000-000000000001',null,1);
-- Independently calculated fixture rows match the walk goldens in the domain suite.
create function pg_temp.walk_evidence() returns jsonb language sql as $$
select jsonb_agg(jsonb_build_object('seat',2,'player','73000000-0000-4000-8000-000000000001','metric',m,
  'qualified',q,'reason',why,'numerator',n,'denominator',d,'opportunities',d,'sequences','[]'::jsonb,
  'coverage','complete_import','position','BB'))
from (values ('hands',true,null,1,1),('vpip',false,'no_voluntary_decision',0,0),
 ('net',true,null,50,1),('bb100',true,null,50,1),('returns',true,null,50,1),
 ('awards',true,null,100,1),('contributions',true,null,100,1)) as t(m,q,why,n,d)
$$;
select is((public.statistics_totals('core-nlhe-1','{}')->>'pending'),'1','A new active revision is visible as pending');
select lives_ok($$select public.persist_core_statistics('76000000-0000-4000-8000-000000000001','core-nlhe-1','[]','interrupted')$$,'A failed attempt is recorded');
select is((public.statistics_totals('core-nlhe-1','{}')->>'failed'),'1','Reports disclose failed derivation');
select lives_ok($$select public.persist_core_statistics('76000000-0000-4000-8000-000000000001','core-nlhe-1',pg_temp.walk_evidence())$$,'Retry commits evidence');
select lives_ok($$select public.persist_core_statistics('76000000-0000-4000-8000-000000000001','core-nlhe-1',pg_temp.walk_evidence())$$,'Repeat execution is idempotent');
select is((select count(*) from public.metric_evidence),7::bigint,'Duplicate backfill adds no rows');
select is((select j->>'n' from jsonb_array_elements(public.statistics_totals('core-nlhe-1','{}')->'tallies') j where j->>'metric'='net'),'50','Database net totals match the TypeScript walk golden');
select is((select j->>'blind' from jsonb_array_elements(public.statistics_totals('core-nlhe-1','{}')->'tallies') j where j->>'metric'='bb100'),'100','SQL preserves exact per-stake denominator input');
select is((select outcome from public.statistics_drill('core-nlhe-1','{}','vpip','exclusions',0)),'no_voluntary_decision','Drill-down returns the source exclusion');
select is((public.statistics_totals('core-nlhe-1','{"position":"BTN"}')->>'selected'),'0','Position filter excludes the entire player-hand');
select is(public.poker_workspace_overview('{}','money')#>>'{totals,observed}','1','Overview counts the active hero hand');
select is(public.poker_workspace_overview('{}','money')#>>'{financial,net}','50','Overview reads exact reconciled cash net');
select is(public.poker_workspace_overview('{}','money')#>>'{series,-1,actual}','50','The last chart point reconciles to the displayed money net');
select is(public.poker_workspace_overview('{}','money')#>>'{series,-1,hands}','1','The horizontal axis counts reconciled hands');
select is((public.poker_workspace_overview('{}','bb')#>>'{series,-1,actual}')::numeric,0.5::numeric,'The big blind chart uses the actual hand blind');
select is(public.poker_workspace_overview('{}','money')#>>'{positions,0,net}','50','The positional cash net uses the same active financial evidence');
select is(public.poker_workspace_overview('{"scopeUnit":"USD:2"}','money')#>>'{totals,observed}','0','Overview respects the selected unit');
select is((select count(*) from public.poker_scoped_hand_library('{"scopeUnit":"USD:2"}')),0::bigint,'Scoped Hand History uses the same unit');
select is((select count(*) from public.poker_scoped_hand_library('{"scopeUnit":"CAD:2"}')),1::bigint,'Scoped Hand History returns the compatible hand');
select is((public.statistics_totals('core-nlhe-next','{}')->>'pending'),'1','A different calculation version invalidates the current report');
select is(public.finance_hand_report('{}','source','item','money')#>>'{totals,unclassified}','50','Without advanced evidence, reconciled net is unclassified');
select is(public.finance_hand_report('{}','source','item','money')#>>'{series,-1,cumulative}','50','Hand chart endpoint matches reconciled net');
select pg_temp.stats_walk('76000000-0000-4000-8000-000000000002','76000000-0000-4000-8000-000000000001',2);
select is((public.statistics_totals('core-nlhe-1','{}')->'tallies'),'[]'::jsonb,'Prior revision never contributes to current aggregates');
select is((select count(*) from public.metric_evidence),7::bigint,'Previous revision evidence is retained');
-- A recorded selective hand can support a descriptive count, but cannot
-- enter a representative frequency denominator by default.
select public.persist_core_statistics('76000000-0000-4000-8000-000000000002','selective-test',
 (select jsonb_agg(e||'{"coverage":"selective_live_hand","qualified":true,"reason":null,"numerator":1,"denominator":1,"opportunities":1}'::jsonb)
 from jsonb_array_elements(pg_temp.walk_evidence()) e where e->>'metric'='vpip'));
select is((select j->>'reason' from jsonb_array_elements(public.statistics_totals('selective-test','{}')->'tallies') j),
 'non_representative_sample','Selective VPIP stays out of the representative denominator');
select is((select j->>'d' from jsonb_array_elements(public.statistics_totals('selective-test','{"sample":"descriptive"}')->'tallies') j),
 '1','Explicit descriptive sampling includes supported selective evidence');
-- An independent synthetic SQL golden covers split positional groups and exclusion handling.
create function pg_temp.advanced_rows() returns jsonb language sql as $$
select jsonb_agg(jsonb_build_object(
  'seat',2,'player','73000000-0000-4000-8000-000000000001',
  'coverage',case when m='rfi' then 'selective_live_hand' else 'complete_import' end,'position','BB',
  'metric',m,'qualified',q,'reason',reason,'numerator',n,'denominator',d,'opportunities',d,
  'opportunityKey',k,'context',context,'sequences',seq
)) from (values
  ('advanced_context',false,null,0,0,'player-hand','{"tableSize":2,"starting":"AKs","cardCoverage":"known","flopCohort":"heads_up"}'::jsonb,'[]'::jsonb),
  ('call_cbet',true,null,1,1,'flop:oop','{"street":"flop","relative":"oop"}'::jsonb,'[12]'::jsonb),
  ('call_cbet',true,null,0,1,'turn:ip','{"street":"turn","relative":"ip"}'::jsonb,'[16]'::jsonb),
  ('rfi',true,null,1,1,'preflop:unknown','{"street":"preflop","relative":"unknown"}'::jsonb,'[]'::jsonb),
  ('showdowns',true,null,0,1,'player-hand','{}'::jsonb,'[16]'::jsonb),
  ('wtsd',false,'showdown_unknown',0,0,'player-hand','{}'::jsonb,'[]'::jsonb)
) as t(m,q,reason,n,d,k,context,seq)
$$;
select is((public.statistics_totals('advanced-nlhe-1','{}')->>'pending'),'1','Advanced status is independent of other calculations');
select is((public.statistics_totals('advanced-nlhe-1','{"starting":"AKs"}')->>'pending'),'1','Unclassified pending revisions remain visible with a context filter');
select public.persist_core_statistics('76000000-0000-4000-8000-000000000002','advanced-nlhe-1','[]','interrupted');
select is((public.statistics_totals('advanced-nlhe-1','{"starting":"AKs"}')->>'failed'),'1','Unclassified failures remain visible with a context filter');
select lives_ok($$select public.persist_core_statistics('76000000-0000-4000-8000-000000000002','advanced-nlhe-1',pg_temp.advanced_rows())$$,'Advanced evidence persists after a failure');
select lives_ok($$select public.persist_core_statistics('76000000-0000-4000-8000-000000000002','advanced-nlhe-1',pg_temp.advanced_rows())$$,'Advanced repeat is idempotent');
select is((select count(*) from public.metric_evidence where metric_key='call_cbet'),2::bigint,'Grouped action rows are written once');
select is((select (j->>'n') || '/' || (j->>'d') || '/' || (j->>'qualified') from jsonb_array_elements(public.statistics_totals('advanced-nlhe-1','{}')->'tallies') j where j->>'metric'='call_cbet'),'1/2/1','SQL sums two decisions and one distinct player-hand');
select is((select (j->>'n') || '/' || (j->>'d') from jsonb_array_elements(public.statistics_totals('advanced-nlhe-1','{"relative":"oop","street":"flop","position":"BB","starting":"AKs"}')->'tallies') j where j->>'metric'='call_cbet'),'1/1','Dimension filters restrict both numerator and denominator');
select is((public.statistics_totals('advanced-nlhe-1','{"starting":"AA"}')->>'selected'),'0','Card class filters the full population');
select is((select supporting_sequences from public.statistics_drill('advanced-nlhe-1','{"relative":"ip"}','call_cbet','denominator',0)),array[16],'Drill-down follows the same decision-position filter');
select is((select outcome from public.statistics_drill('advanced-nlhe-1','{}','wtsd','exclusions',0)),'showdown_unknown','Drill-down exposes the advanced exclusion');
select is((select j->>'d' from jsonb_array_elements(public.statistics_totals('advanced-nlhe-1','{}')->'tallies') j where j->>'metric'='rfi'),'0','Selective live decisions stay out of advanced representative rates');
select is((select j->>'d' from jsonb_array_elements(public.statistics_totals('advanced-nlhe-1','{"sample":"descriptive"}')->'tallies') j where j->>'metric'='rfi'),'1','Descriptive advanced rates include observed selective decisions');
select is((public.statistics_totals('core-nlhe-1','{}')->>'pending'),'1','Advanced backfill leaves the edited core version pending');
-- M5 reads the same active revision and raw tallies for every grouping.
select is(public.study_report('{}','starting',array['hero'],array['call_cbet'])->'status'->>'known','1','Starting matrix counts only known classes');
select is(public.study_report('{}','starting',array['hero'],array['call_cbet'])->'status'->>'core_pending','1','A currently uncalculated revision stays provisional');
select is((select (e->>'n')||'/'||(e->>'d') from jsonb_array_elements(
  public.study_report('{}','starting',array['hero'],array['call_cbet'])->'rows') r,
  jsonb_array_elements(r->'sample'->'tallies') e where r->>'cohort'='AKs'),'1/2','One class combines raw opportunities before division');
select is((select (e->>'n')||'/'||(e->>'d') from jsonb_array_elements(
  public.study_report('{}','relative',array['hero'],array['call_cbet'])->'rows') r,
  jsonb_array_elements(r->'sample'->'tallies') e where r->>'cohort'='oop'),'1/1','Relative position separates the faced decisions');
select is((select (e->>'n')||'/'||(e->>'d') from jsonb_array_elements(
  public.study_report('{}','starting',array['hero'],array['rfi'])->'rows') r,
  jsonb_array_elements(r->'sample'->'tallies') e where r->>'cohort'='AKs'),'0/0','Selective evidence stays out of representative rates');
select is((select (e->>'n')||'/'||(e->>'d') from jsonb_array_elements(
  public.study_report('{"sample":"descriptive"}','starting',array['hero'],array['rfi'])->'rows') r,
  jsonb_array_elements(r->'sample'->'tallies') e where r->>'cohort'='AKs'),'1/1','Recorded-sample selector includes supported selective evidence');
select is((select count(*) from public.study_hands('{"tableSize":"2","starting":"AKs","position":"BB"}','hero',0)),1::bigint,'Supporting hands match class, table size and position together');
select is((select recorded from public.study_players('{}','hero','','hands',0)),'1','Directory searches the alias and counts active hands');
select is(public.finance_hand_report('{}','source','item','money')#>>'{progress,pending}','1','Financial reports reflect the edited revision pending backfill');
select public.persist_core_statistics('76000000-0000-4000-8000-000000000002','core-nlhe-1',pg_temp.walk_evidence());
select is(public.finance_hand_report('{}','source','item','money')#>>'{totals,net}','50','Recalculating the active revision restores its own net');
select is((select (t->>'net')::numeric=coalesce((t->>'showdown')::numeric,0)+
    coalesce((t->>'non_showdown')::numeric,0)+coalesce((t->>'unclassified')::numeric,0)
    and (t->>'non_showdown')::numeric=50 from (select public.finance_hand_report('{}','source','day','money')->'totals' t) report),
  true,'Showdown categories reconcile to known net and use observed non-showdown evidence');
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000002',true);
select is(public.finance_hand_report('{}','source','item','money')#>>'{totals,net}',null,'Other owners cannot read hand financial data');
select is(public.poker_workspace_overview('{}','money')#>>'{totals,observed}','0','Other owners cannot read Overview data');
select is((select count(*) from public.poker_scoped_hand_library('{}')),0::bigint,'Other owners cannot read scoped Hand History');
select is((public.statistics_totals('core-nlhe-1','{"player":"all"}')->>'recorded'),'0','Other owners cannot query these hands');
select is(public.study_report('{}','starting',array['all'],array['hands'])->'rows','[]'::jsonb,'Other owners cannot access grouped study rows');
select is((public.statistics_totals('advanced-nlhe-1','{"player":"all"}')->>'recorded'),'0','Other owners cannot read advanced evidence or context');
select throws_ok($$select public.persist_core_statistics('76000000-0000-4000-8000-000000000002','advanced-nlhe-1','[]')$$,'42501',null,'Other owners cannot write advanced evidence');
select throws_ok($$select public.persist_core_statistics('76000000-0000-4000-8000-000000000001','core-nlhe-1','[]')$$,'42501',null,'Other owners cannot modify evidence');
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
select public.delete_hand_library_hand('72000000-0000-4000-8000-000000000001','76000000-0000-4000-8000-000000000002');
select is((select count(*) from public.metric_evidence),0::bigint,'Deleting a hand cascades evidence');
select is((public.statistics_totals('core-nlhe-1','{}')->>'recorded'),'0','Deleted hands stop contributing');
select is((select count(*) from public.statistics_drill('advanced-nlhe-1','{}','call_cbet','denominator',0)),0::bigint,'Deleted advanced evidence is unavailable in drill-down');
select is(public.study_report('{}','starting',array['hero'],array['hands'])->'rows','[]'::jsonb,'Deleted hands disappear from grouped study');
select is(public.finance_hand_report('{}','source','item','money')#>>'{totals,net}',null,'Deleted hands disappear from financial reports');
select * from finish();
rollback;
