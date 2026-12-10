begin;
create extension if not exists pgtap with schema extensions;
select plan(19);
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
select is((public.statistics_totals('core-nlhe-next','{}')->>'pending'),'1','A different calculation version invalidates the current report');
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
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000002',true);
select is((public.statistics_totals('core-nlhe-1','{"player":"all"}')->>'recorded'),'0','Other owners cannot query these hands');
select throws_ok($$select public.persist_core_statistics('76000000-0000-4000-8000-000000000001','core-nlhe-1','[]')$$,'42501',null,'Other owners cannot modify evidence');
select set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);
select public.delete_hand_library_hand('72000000-0000-4000-8000-000000000001','76000000-0000-4000-8000-000000000002');
select is((select count(*) from public.metric_evidence),0::bigint,'Deleting a hand cascades evidence');
select is((public.statistics_totals('core-nlhe-1','{}')->>'recorded'),'0','Deleted hands stop contributing');
select * from finish();
rollback;
