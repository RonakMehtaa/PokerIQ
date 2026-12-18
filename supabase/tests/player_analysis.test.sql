begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users(id,email) values
 ('a1250000-0000-4000-8000-000000000001','players-owner@example.test'),
 ('a1250000-0000-4000-8000-000000000002','players-other@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','a1250000-0000-4000-8000-000000000001',true);
create temp table people as select i,gen_random_uuid() id from generate_series(1,5) i;
insert into public.player_identities(id,namespace,source_key,alias)
select id,case i when 3 then 'pokercraft' else 'manual' end,
  (array['Hero','Maple','Maple','Anonymous 4','Ash'])[i],
  (array['Hero','Maple','Maple','Anonymous 4','Ash'])[i]
from people;
create temp table games as select i, gen_random_uuid() hand, gen_random_uuid() rev,
 case when i=1 then 2 else 6 end::smallint capacity,
 case when i=2 then 'CAD' else 'USD' end currency,
 case i when 3 then 3 when 4 then 4 else 2 end opponent
from generate_series(1,5) i;
insert into public.hands(id,namespace,idempotency_key,mode)
select hand,'manual','player-test:'||i,'cash' from games;
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,status,origin,capacity,occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind)
select rev,hand,'manual','cash',1,'complete','manual',capacity,('2026-03-01'::date+i)::timestamptz,1,currency,2,50,100 from games;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
select g.rev,g.capacity,s.seat,p.id,true,case when s.seat=1 then 'BTN' when s.seat=2 then 'BB' else 'SB' end
from games g cross join lateral(values(1,1),(2,g.opponent),(3,5)) s(seat,pid)
join people p on p.i=s.pid where s.seat<3 or g.capacity=6;
insert into public.pots(revision_id,pot_index,gross,eligibility_known,attribution)
select rev,0,500,true,'observed' from games where i in (1,2);
insert into public.pot_eligibility(revision_id,pot_id,seat_index)
select p.revision_id,p.id,s.seat_index from public.pots p join public.hand_seats s on s.revision_id=p.revision_id;
update public.hand_revisions set sealed=true;
update public.hands h set active_revision_id=g.rev from games g where h.id=g.hand;
insert into public.calculation_versions(calculation_key,version,metadata) values
 ('core_statistics','core-nlhe-1','{}'),('core_statistics','advanced-nlhe-1','{}');
insert into public.metric_revision_runs(revision_id,calculation_version_id,status)
select g.rev,v.id,'ready' from games g cross join public.calculation_versions v where g.i<5;
insert into public.metric_evidence(revision_id,seat_index,player_id,calculation_version_id,metric_key,opportunity_key,eligibility,numerator,denominator,opportunities,supporting_sequences,coverage)
select g.rev,s.seat_index,s.player_id,v.id,k.metric,'player-hand','eligible',
case k.metric when 'vpip' then case when g.i=2 and s.seat_index=2 then 0 else 1 end
 when 'net' then case when g.i=2 then -50 else 100 end else 1 end,
1,1,'{}','complete_manual'
from games g join public.hand_seats s on s.revision_id=g.rev cross join public.calculation_versions v
cross join lateral(values('vpip'),('net'),('showdowns')) k(metric)
where g.i<5 and ((k.metric='showdowns')=(v.version='advanced-nlhe-1')) and (k.metric<>'showdowns' or g.i=1)
and (k.metric<>'net' or s.seat_index=1);
insert into public.metric_evidence(revision_id,seat_index,player_id,calculation_version_id,metric_key,
  opportunity_key,eligibility,numerator,denominator,opportunities,supporting_sequences,coverage,evidence_position,evidence_context)
select g.rev,s.seat_index,s.player_id,v.id,'advanced_context','player-hand','eligible',1,1,1,'{}','complete_manual',
  'CO','{"flopCohort":"heads_up"}'
from games g join public.hand_seats s on s.revision_id=g.rev cross join public.calculation_versions v
where g.i=2 and s.seat_index=2 and v.version='advanced-nlhe-1';

create function pg_temp.directory(p_name text default '',p_min integer default 0,p_sort text default 'hands') returns jsonb language sql as $$
select public.player_analytics_directory('{"sample":"descriptive"}',p_name,'',p_sort,p_min,0)
$$;
create temp table test_ids as select i,id from people;
create function pg_temp.encounters(p_id uuid,p_filters jsonb default '{"sample":"descriptive"}') returns jsonb language sql as $$
select public.player_encounters(p_filters,p_id,'shared')
$$;
select is(pg_temp.directory()->>'total','4','placeholder is absent from longitudinal counts');
select is(pg_temp.directory()->>'uncertain','1','one ambiguous label is disclosed');
select is(pg_temp.directory('Maple')->>'total','2','identical displayed names are separate across sources');
select is(pg_temp.directory('Maple')#>>'{rows,0,hands}','3','repeat source identity is pooled across active revisions');
select is(pg_temp.directory('Maple')#>>'{rows,0,rates,vpip,n}','1','hidden-card player actions qualify');
select is(pg_temp.directory('Maple')#>>'{rows,0,rates,vpip,d}','2','the pending revision does not add an opportunity');
select is(pg_temp.directory('Maple')#>>'{rows,0,incomplete}','1','pending player evidence is identified');
select is(pg_temp.directory('Maple',2)->>'total','1','minimum count is applied before pagination');
select is(pg_temp.directory('Maple',0,'vpip')#>>'{rows,0,namespace}','pokercraft','rate sorting compares weighted values server-side');
select is(public.player_analytics_directory('{"sample":"descriptive"}','Maple','','vpip',0,1)
  #>>'{rows,0,rates,vpip,d}','2','the second ranked player retains the full displayed denominator');
select is(public.player_analytics_directory('{"position":"BB"}','Maple','','hands',0,0)
  #>>'{rows,0,hands}','2','position scoping uses the canonical seat when derived position is unavailable');
select is(public.player_analytics_directory('{"position":"CO","flopCohort":"heads_up"}','','','hands',0,0)
  #>>'{rows,0,alias}','Maple','position and flop context use the same active seat evidence');
create temp table encounters as select pg_temp.encounters((select id from test_ids where i=2)) report;
select is((select x->>'hands' from encounters,jsonb_array_elements(report->'summary') x where x->>'bucket'='table'),'3','same-table cohort includes each completed hand once');
select is((select x->>'hands' from encounters,jsonb_array_elements(report->'summary') x where x->>'bucket'='voluntary'),'1','both voluntary decisions require evidence');
select is((select x->>'hands' from encounters,jsonb_array_elements(report->'summary') x where x->>'bucket'='heads_up'),'1','heads-up eligibility is separate');
select is((select x->>'hands' from encounters,jsonb_array_elements(report->'summary') x where x->>'bucket'='multiway'),'1','multiway eligibility is separate');
select is((select x->>'hands' from encounters,jsonb_array_elements(report->'summary') x where x->>'bucket'='showdown'),'1','shared showdown is supported for both seats');
select is((select x->>'net' from encounters,jsonb_array_elements(report->'financial') x where x->>'bucket'='multiway' and x->>'unit'='CAD:2'),'-50','multiway result is hero net in its own currency');
select is((select count(*) from encounters,jsonb_array_elements(report->'financial') x where x->>'bucket'='shared'),2::bigint,'cash currencies are never pooled');
select is((select jsonb_array_length(report->'examples') from encounters),2,'supporting hand links use the selected encounter');
select is(jsonb_array_length(pg_temp.encounters((select id from test_ids where i=2),'{"capacity":"2"}')->'examples'),1,'table capacity scopes encounters');
insert into public.hand_revisions(id,hand_id,namespace,mode,revision_no,previous_revision_id,status,origin,capacity,occurred_at,hero_seat,currency,minor_scale,small_blind,big_blind)
select 'a1250000-0000-4000-8000-000000000005',hand,'manual','cash',2,rev,'complete','manual',capacity,'2026-03-02',1,currency,2,50,100 from games where i=1;
insert into public.hand_seats(revision_id,capacity,seat_index,player_id,dealt_in,position)
select 'a1250000-0000-4000-8000-000000000005',capacity,seat_index,player_id,dealt_in,position
from public.hand_seats where revision_id=(select rev from games where i=1);
update public.hand_revisions set sealed=true where id='a1250000-0000-4000-8000-000000000005';
update public.hands set active_revision_id='a1250000-0000-4000-8000-000000000005' where id=(select hand from games where i=1);
select is(pg_temp.directory('Maple',2)#>>'{rows,0,rates,vpip,n}','0','a revised hand cannot contribute superseded opponent evidence');
select is(pg_temp.directory('Maple',2)#>>'{rows,0,incomplete}','2','new revision returns to pending coverage');
select is(jsonb_array_length(pg_temp.encounters((select id from test_ids where i=2))->'examples'),1,'encounters use only active revisions');
select set_config('request.jwt.claim.sub','a1250000-0000-4000-8000-000000000002',true);
select is(pg_temp.directory()->>'total','0','foreign directory identities are isolated');
select is(jsonb_array_length(pg_temp.encounters((select id from test_ids where i=2))->'examples'),0,'foreign player encounters are isolated');
select * from finish();
rollback;
