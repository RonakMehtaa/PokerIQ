-- Ready-made reports reuse the M9 observation, filter and tally contracts.
-- These classifications describe recorded evidence. Each hand receives at most
-- one primary preflop action; sizing reflects the first recorded raise.
create function public.ready_report_facts(p_revision uuid,p_facts jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
select p_facts || jsonb_build_object(
 'preflop_action',case
   when (p_facts->'_evidence'->'four_bet'->>'n')::numeric>0 then 'four_bet'
   when (p_facts->'_evidence'->'cold_four_bet'->>'n')::numeric>0 then 'four_bet'
   when (p_facts->'_evidence'->'three_bet'->>'n')::numeric>0 then 'three_bet'
   when p_facts->>'core_state'='pending' or p_facts->>'advanced_state'='pending' then 'pending'
   when (p_facts->'_evidence'->'limp_call'->>'n')::numeric>0 then 'limp_call'
   when (p_facts->'_evidence'->'sb_call_steal'->>'n')::numeric>0 or (p_facts->'_evidence'->'bb_call_steal'->>'n')::numeric>0 then 'blind_call'
   when (p_facts->'_evidence'->'cold_call'->>'n')::numeric>0 then 'cold_call'
   when (p_facts->'_evidence'->'rfi'->>'n')::numeric>0 then 'open_raise'
   when (p_facts->'_evidence'->'open_limp'->>'n')::numeric>0 then 'open_limp'
   when (p_facts->'_evidence'->'vpip'->>'n')::numeric>0 then 'other_voluntary'
   when (p_facts->'_evidence'->'vpip'->>'n')::numeric=0 then 'no_voluntary_entry' end,
 'blind_response',case
   when coalesce((p_facts->'_evidence'->'sb_raise_steal'->>'n')::numeric,(p_facts->'_evidence'->'bb_raise_steal'->>'n')::numeric)>0 then 'raise'
   when coalesce((p_facts->'_evidence'->'sb_call_steal'->>'n')::numeric,(p_facts->'_evidence'->'bb_call_steal'->>'n')::numeric)>0 then 'call'
   when coalesce((p_facts->'_evidence'->'sb_fold_steal'->>'n')::numeric,(p_facts->'_evidence'->'bb_fold_steal'->>'n')::numeric)>0 then 'fold' end,
 'opener_position',first_raise.position,
 'open_size',case when first_raise.size is null then null when first_raise.size<2.5 then 'under2_5' when first_raise.size<3.5 then '2_5to3_5' else '3_5plus' end,
 'pot_size',case when pot.value is null then null when pot.value<10 then 'under10' when pot.value<25 then '10to25' when pot.value<50 then '25to50' when pot.value<100 then '50to100' else '100plus' end,
 'spr_band',case when spr.value is null then null when spr.value<2 then 'under2' when spr.value<5 then '2to5' when spr.value<10 then '5to10' else '10plus' end,
 'blind_size',split_part(p_facts->>'stakes','/',2),'small_blind',split_part(p_facts->>'stakes','/',1),
 'batch',coalesce(batches.ids,'[]'))
from lateral (select (p_facts->>'pot_bb')::numeric value) pot
cross join lateral (select (p_facts->>'spr')::numeric value) spr
left join lateral (
 select coalesce(e.evidence_position,s.position) position,
   a.raise_to::numeric/nullif((p_facts->>'blind')::numeric,0) size
 from public.hand_events a join public.hand_seats s on (s.owner_id,s.revision_id,s.seat_index)=(a.owner_id,a.revision_id,a.seat_index)
 left join public.calculation_versions v on v.owner_id=a.owner_id and v.calculation_key='core_statistics' and v.version='core-nlhe-1'
 left join public.metric_evidence e on (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(a.owner_id,a.revision_id,a.seat_index,v.id)
   and e.metric_key='hands' and e.opportunity_key='player-hand'
 where a.owner_id=(select auth.uid()) and a.revision_id=p_revision and a.street='preflop' and a.kind='raise'
   and a.raise_to>0 and p_facts->>'pot' is not null and jsonb_typeof(p_facts->'_actions')='array'
 order by a.sequence limit 1
) first_raise on true
left join lateral (
 select jsonb_agg(distinct f.batch_id) ids
 from public.hand_revisions rev join public.source_records sr on (sr.owner_id,sr.hand_id)=(rev.owner_id,rev.hand_id)
 join public.import_file_records r on (r.owner_id,r.source_record_id)=(sr.owner_id,sr.id)
 join public.import_batch_files f on (f.owner_id,f.id)=(r.owner_id,r.file_id)
 where rev.owner_id=(select auth.uid()) and rev.id=p_revision and r.status in ('accepted','partial','duplicate')
) batches on true
$$;

create function public.ready_report_membership(p_a jsonb,p_b jsonb,p_cash boolean)
returns table(hand_id uuid,revision_id uuid,facts jsonb,a boolean,b boolean)
language sql stable security invoker set search_path='' set jit=off as $$
with basic as materialized (
 select public.analysis_prefilter(p_a->'filter') a,public.analysis_prefilter(p_b->'filter') b
), candidates as materialized (
 select o.hand_id,o.revision_id,o.facts
 from public.analysis_observations o cross join basic
 where (not p_cash or o.basic_facts->>'mode'='cash')
 and (basic.a is null or public.analysis_matches(o.basic_facts,basic.a) is true
   or p_b is not null and (basic.b is null or public.analysis_matches(o.basic_facts,basic.b) is true))
 limit 15001
), scoped as materialized (
 select c.hand_id,c.revision_id,public.ready_report_facts(c.revision_id,c.facts) facts from candidates c
)
select s.hand_id,s.revision_id,s.facts,public.analysis_matches(s.facts,p_a->'filter') is true,
 p_b is not null and public.analysis_matches(s.facts,p_b->'filter') is true from scoped s
$$;
revoke all on function public.ready_report_facts(uuid,jsonb),public.ready_report_membership(jsonb,jsonb,boolean) from public,anon;
grant execute on function public.ready_report_facts(uuid,jsonb),public.ready_report_membership(jsonb,jsonb,boolean) to authenticated;

create or replace function public.analysis_validate_filter(p_node jsonb,p_depth int default 1)
returns int language plpgsql immutable set search_path='' as $$
declare child jsonb; cost int:=0; field text:=p_node->>'field'; op text:=p_node->>'op'; vals jsonb:=p_node->'values'; v text; n int;
begin
 if jsonb_typeof(p_node) is distinct from 'object' or p_depth>4 then raise exception 'Invalid filter depth or node' using errcode='22023'; end if;
 if p_node?'join' then
   if p_node->>'join' not in ('and','or') or jsonb_typeof(p_node->'nodes') is distinct from 'array'
      or jsonb_array_length(p_node->'nodes')>12 or (p_depth>1 and jsonb_array_length(p_node->'nodes')=0)
      or (p_node?'not' and jsonb_typeof(p_node->'not')<>'boolean') then raise exception 'Invalid filter group' using errcode='22023'; end if;
   for child in select value from jsonb_array_elements(p_node->'nodes') loop
     cost:=cost+public.analysis_validate_filter(child,p_depth+1);
     if cost>24 then raise exception 'Filter complexity limit exceeded' using errcode='22023'; end if;
   end loop;
   return cost;
 elsif p_node?'sequence' then
   if jsonb_typeof(p_node->'sequence') is distinct from 'array' or jsonb_array_length(p_node->'sequence') not between 2 and 5
      or jsonb_typeof(p_node->'consecutive') is distinct from 'boolean' then raise exception 'Invalid action sequence' using errcode='22023'; end if;
   for child in select value from jsonb_array_elements(p_node->'sequence') loop
     if not coalesce(child->>'street' in ('preflop','flop','turn','river') and child->>'actor' in ('hero','opponent','any')
       and child->>'action' in ('check','fold','call','bet','raise','all_in'),false) then raise exception 'Invalid action sequence step' using errcode='22023'; end if;
   end loop;
   return 4;
 end if;
 if not coalesce(
   field in ('occurred_at','source','namespace','venue','session_id','session_name','mode','format','currency','stakes','table_size',
     'players','hero_id','status','coverage','reconciliation','review','tags','notes','hole','starting','shape','texture','river_category',
     'position','relative','depth','effective','starting_stack','remaining','spr','dealt','flop_players','turn_players','river_players','cohort',
     'pot','final_pot','pot_bb','net','result','all_in_eligible','adjustment_status','adjustment','rake','fees','showdown','street','street_action','checked_through_flop','walk','unit','batch','preflop_action','blind_response','opener_position','open_size','pot_size','spr_band','blind_size','small_blind')
   or field ~ '^(flop|turn|river)_(cards|ranks|suits|pairing|connected|high)$'
   or field ~ '^e:(vpip|pfr|three_bet|four_bet|cold_four_bet|fold_to_three_bet(_opener|_other)?|call_three_bet|rfi|open_limp|limp_(call|fold|raise)|cold_call|squeeze|fold_to_four_bet|steal_(attempt|success)|(sb|bb)_(fold|call|raise)_steal|cbet_(flop|turn|river)|delayed_cbet_turn|fold_cbet_(flop|turn|river)|(call|raise)_cbet(_street)?|(donk|check_raise|fold_bet|call_bet|raise_bet)_(flop|turn|river)|fold_check_raise(_street)?|probe_(turn|river)|(double|triple)_barrel|wtsd|wsd|wwsf|saw_(flop|turn|river)|showdowns|won_(showdown|no_showdown))$',false)
   or not coalesce(op in ('eq','ne','in','not_in','range','gt','lt','contains','known','unknown'),false)
   or jsonb_typeof(vals) is distinct from 'array' then raise exception 'Unsupported filter field or operator' using errcode='22023'; end if;
 n:=jsonb_array_length(vals);
 if (op in ('known','unknown') and n<>0) or (op in ('in','not_in') and n not between 1 and 10)
   or (op='range' and n<>2) or (op not in ('known','unknown','range','in','not_in') and n<>1)
   then raise exception 'Invalid filter value count' using errcode='22023'; end if;
 if field in ('starting_stack','remaining','final_pot','net','adjustment','rake','fees') and n>0
   and not coalesce(p_node->>'unit' ~ '^[A-Z]{3}:[0-6]$',false) then raise exception 'Cash comparisons require a currency and scale' using errcode='22023'; end if;
 for v in select value from jsonb_array_elements_text(vals) loop
   if v is null or length(v) not between 1 and 120 or
     ((field in ('table_size','effective','starting_stack','remaining','spr','dealt','flop_players','turn_players','river_players','final_pot','pot_bb','net','adjustment','rake','fees') or field ~ '_high$')
       and v !~ '^-?[0-9]{1,19}(\.[0-9]{1,6})?$')
     or (field='occurred_at' and v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
     then raise exception 'Invalid filter value' using errcode='22023'; end if;
 end loop;
 return 1;
end;
$$;

create or replace function public.analysis_rate_keys()
returns text[] language sql immutable set search_path='' as $$
select array['vpip','pfr','rfi','open_limp','cold_call','three_bet','fold_to_three_bet','four_bet','fold_to_four_bet','squeeze','steal_attempt','sb_fold_steal','bb_fold_steal','sb_call_steal','bb_call_steal','sb_raise_steal','bb_raise_steal','cbet_flop','cbet_turn','cbet_river','delayed_cbet_turn','fold_cbet_flop','fold_cbet_turn','fold_cbet_river','call_cbet','raise_cbet','check_raise_flop','check_raise_turn','check_raise_river','donk_flop','donk_turn','donk_river','probe_turn','probe_river','double_barrel','triple_barrel','afq','wtsd','wsd','wwsf','fold_bet_flop','call_bet_flop','raise_bet_flop','fold_bet_river','call_bet_river','raise_bet_river']::text[]
$$;

create or replace function public.analysis_metric(p_facts jsonb,p_key text,p_sample text)
returns table(unit text,n numeric,d numeric,opportunities numeric,observed boolean,reason text,anchor integer,denominator_anchor integer)
language sql immutable set search_path='' as $$
with inputs as (
 select (p_facts->>'net')::numeric net,(p_facts->>'blind')::numeric blind,p_facts->>'showdown' showdown,
   p_facts->'_evidence'->p_key evidence,
   p_key=any(public.analysis_rate_keys()) rate,
   p_key in ('net','average_net','showdown_net','nonshowdown_net','adjusted','covered_adjustment') financial,
   case when p_key=any(public.analysis_rate_keys()) and p_key not in ('vpip','pfr','three_bet','fold_to_three_bet','four_bet','afq') then p_facts->>'advanced_state' else p_facts->>'core_state' end state
), qualified as (
 select *,case
   when p_key='hands' then 1
   when p_key='blind_defense_response' and (p_sample='descriptive' or p_facts->>'coverage'='complete_import')
        and p_facts->>'blind_response' in ('fold','call','raise') then (p_facts->>'blind_response'<>'fold')::int
   when p_key='average_pot_bb' then (p_facts->>'pot_bb')::numeric
   when p_key='river_bet_seen' and (p_sample='descriptive' or p_facts->>'coverage'='complete_import') and p_facts->>'street'='river' and jsonb_typeof(p_facts->'street_action')='array' then (p_facts->'street_action' ? 'river:bet')::int
   when rate and p_sample='representative' and p_facts->>'coverage'<>'complete_import' then null
   when rate then (evidence->>'n')::numeric
   when p_key='bb100' and p_facts->>'mode'='cash' then net/nullif(blind,0)
   when p_key in ('net','average_net') then net
   when p_key='showdown_net' and showdown='showdown' or p_key='nonshowdown_net' and showdown='no-showdown' then net
   when p_key='adjusted' then (p_facts->>'adjusted')::numeric
   when p_key='covered_adjustment' then (p_facts->>'adjustment')::numeric end val
 from inputs
)
select case when financial then p_facts->>'unit' when rate or p_key in ('river_bet_seen','blind_defense_response') then 'rate' when p_key='average_pot_bb' then 'bb' when p_key='bb100' then case when p_facts?'preflop_action' then 'bb100:'||(p_facts->>'unit') else 'bb100' end else 'hands' end,
 val,case when val is null then null when rate then (evidence->>'d')::numeric else 1 end,
 case when val is null then null when rate then (evidence->>'o')::numeric else 1 end,
 val is not null,case when val is not null then null
   when rate and p_sample='representative' and p_facts->>'coverage'<>'complete_import' then 'non_representative_sample'
   when p_key='covered_adjustment' then case when p_facts->>'adjustment_status' in ('pending','awaiting_net') then 'pending'
     when p_facts->>'adjustment_status'='failed' then 'failed' else coalesce(p_facts->>'adjustment_reason',p_facts->>'adjustment_status') end
   when state in ('pending','failed') then state
   when p_key in ('showdown_net','nonshowdown_net') and p_facts->>'advanced_state' in ('pending','failed') then p_facts->>'advanced_state'
   when p_key in ('showdown_net','nonshowdown_net') and showdown is not null and net is not null then 'other_showdown_cohort'
   when p_key='bb100' and p_facts->>'mode'<>'cash' then 'non_cash_unit'
   else coalesce(evidence->'reasons'->>0,'evidence_unavailable') end,
 (evidence->>'anchor')::integer,(evidence->>'denominator_anchor')::integer
from qualified;
$$;

-- The profitability template only needs finance and contextual evidence. Read
-- those facts without building the Explorer's event and board payloads.
create function public.ready_profit_membership(p_sample jsonb)
returns table(hand_id uuid,revision_id uuid,facts jsonb,a boolean,b boolean)
language sql stable security invoker set search_path='' set jit=off as $$
with filter_spec as materialized (
  select public.analysis_prefilter(p_sample->'filter') basic
), scoped as materialized (
  select a.*,jsonb_build_object('occurred_at',(a.occurred_at at time zone 'UTC')::date::text,
    'source',a.source_kind,'namespace',a.namespace,'mode',a.mode,'currency',a.currency,
    'table_size',a.capacity,'coverage',a.coverage,'session_id',a.session_id) basics
  from public.statistics_active_hands a join public.hand_revisions r
    on (r.owner_id,r.id)=(a.owner_id,a.revision_id)
  cross join filter_spec f
  where a.owner_id=(select auth.uid()) and r.status='complete' and r.sealed
    and (f.basic is null or public.analysis_matches(jsonb_build_object(
      'occurred_at',(a.occurred_at at time zone 'UTC')::date::text,'source',a.source_kind,
      'namespace',a.namespace,'mode',a.mode,'currency',a.currency,'table_size',a.capacity,
      'coverage',a.coverage,'session_id',a.session_id),f.basic) is true)
  limit 15001
), projected as materialized (
  select a.hand_id,a.revision_id,public.ready_report_facts(null,a.basics || jsonb_build_object(
    'occurred_at',to_char(a.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'native_id',h.native_hand_id,'session_name',s.label,
    'unit',case when a.currency is not null then a.currency||':'||a.minor_scale else 'chips:'||a.tournament_id end,
    'blind',a.big_blind::text,'stakes',a.small_blind::text||'/'||a.big_blind::text,'blind_size',a.big_blind::text,'small_blind',a.small_blind::text,
    'core_state',coalesce(c.status,'pending'),'advanced_state',coalesce(v.status,'pending'),
    'net',e.items->'net'->>'n','_evidence',coalesce(e.items,'{}'),
    'position',coalesce(nullif(ctx.evidence_position,'unknown'),hero.position),
    'relative',nullif(ctx.evidence_context->>'flopPosition','unknown'),
    'depth',nullif(ctx.evidence_context->>'depth','unknown'),
    'pot',nullif(ctx.evidence_context->>'pot','unknown'),
    'cohort',nullif(ctx.evidence_context->>'flopCohort','unknown'),
    'flop_players',ctx.evidence_context->'flopPlayers',
    'starting',coalesce(ctx.evidence_context->>'starting',known.class),
    'pot_bb',gross.total/nullif(a.big_blind,0),
    'showdown',case when (e.items->'showdowns'->>'n')::numeric>0 then 'showdown'
      when (e.items->'showdowns'->>'n')::numeric=0 then 'no-showdown' end
  )) facts
  from scoped a
  join public.hands h on (h.owner_id,h.id)=(a.owner_id,a.hand_id)
  left join public.sessions s on (s.owner_id,s.id)=(a.owner_id,a.session_id)
  left join public.hand_seats hero on (hero.owner_id,hero.revision_id,hero.seat_index)=(a.owner_id,a.revision_id,a.hero_seat)
  left join public.calculation_versions cv on cv.owner_id=a.owner_id and cv.calculation_key='core_statistics' and cv.version='core-nlhe-1'
  left join public.calculation_versions av on av.owner_id=a.owner_id and av.calculation_key='core_statistics' and av.version='advanced-nlhe-1'
  left join public.metric_revision_runs c on (c.owner_id,c.revision_id,c.calculation_version_id)=(a.owner_id,a.revision_id,cv.id)
  left join public.metric_revision_runs v on (v.owner_id,v.revision_id,v.calculation_version_id)=(a.owner_id,a.revision_id,av.id)
  left join public.metric_evidence ctx on (ctx.owner_id,ctx.revision_id,ctx.seat_index,ctx.calculation_version_id)=(a.owner_id,a.revision_id,a.hero_seat,av.id)
    and ctx.metric_key='advanced_context' and ctx.opportunity_key='player-hand' and v.status='ready'
  left join lateral (
    select jsonb_object_agg(metric_key,jsonb_build_object('n',n::text)) items from (
      select m.metric_key,sum(m.numerator) n
      from (values (cv.id,c.status,array['net','vpip','four_bet','cold_four_bet','three_bet']),
                   (av.id,v.status,array['showdowns','limp_call','bb_call_steal','sb_call_steal','cold_call','rfi','open_limp'])) version(id,state,keys)
      join public.metric_evidence m on (m.owner_id,m.revision_id,m.seat_index,m.calculation_version_id)=(a.owner_id,a.revision_id,a.hero_seat,version.id)
       and m.metric_key=any(version.keys)
      where version.state='ready' and m.eligibility='eligible' and m.exclusion_reason is null group by m.metric_key
    ) rows
    offset 0
  ) e on true
  left join lateral (
    select case when bool_and(p.gross is not null) then sum(p.gross) end total
    from public.pots p where (p.owner_id,p.revision_id)=(a.owner_id,a.revision_id)
  ) gross on true
  left join lateral (
    select case when cards.c1 is not null and cards.c2 is not null then
      case when left(cards.c1,1)=left(cards.c2,1) then left(cards.c1,1)||left(cards.c2,1)
           else case when strpos('23456789TJQKA',left(cards.c1,1))>=strpos('23456789TJQKA',left(cards.c2,1))
                     then left(cards.c1,1)||left(cards.c2,1) else left(cards.c2,1)||left(cards.c1,1) end
                  ||case when right(cards.c1,1)=right(cards.c2,1) then 's' else 'o' end end end class
    from (select max(card) filter(where slot=1) c1,max(card) filter(where slot=2) c2
          from public.observed_cards where (owner_id,revision_id,seat_index)=(a.owner_id,a.revision_id,a.hero_seat)) cards
    where ctx.evidence_context->>'starting' is null
  ) known on true
)
select p.hand_id,p.revision_id,p.facts,public.analysis_matches(p.facts,p_sample->'filter') is true,false from projected p
$$;
revoke all on function public.ready_profit_membership(jsonb) from public,anon;
grant execute on function public.ready_profit_membership(jsonb) to authenticated;

create or replace function public.analysis_report(p_config jsonb,p_offset int default 0,p_limit int default 24,p_drill jsonb default '{}',p_rows_only boolean default false)
returns jsonb language plpgsql stable security invoker set search_path='' set jit=off set work_mem='16MB' as $$
declare
 sample_a jsonb:=p_config->'sample'; sample_b jsonb:=p_config->'compare';
 grouping text[]; chosen text[]; bucket text:=p_drill->>'bucket'; key text:=p_drill->>'metric';
 first_group text:=p_drill->>'first'; second_group text:=p_drill->>'second'; unit_filter text:=p_drill->>'unit';
 side text:=coalesce(p_drill->>'sample','a'); result jsonb; extended boolean; compact boolean;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if pg_column_size(p_config)>16000 or pg_column_size(p_drill)>1000
   or p_config->>'version' is distinct from '1' or sample_a->>'version' is distinct from '1'
   or not coalesce(sample_a->>'population' in ('representative','descriptive'),false)
   or not coalesce((sample_a->'filter')?'join',false)
   or jsonb_typeof(p_config->'groups') is distinct from 'array'
   or jsonb_typeof(p_config->'metrics') is distinct from 'array'
   or jsonb_array_length(p_config->'groups')>2 or jsonb_array_length(p_config->'metrics') not between 1 and 13
   or p_offset is null or p_offset not between 0 and 50000 or p_limit is null or p_limit not between 1 and 5001
   or side not in ('a','b') or (side='b' and sample_b is null) then
   raise exception 'Invalid or oversized report specification' using errcode='22023';
 end if;
 if public.analysis_validate_filter(sample_a->'filter')>24 then raise exception 'Filter complexity limit exceeded' using errcode='22023'; end if;
 if sample_b is not null then
   if sample_b->>'version' is distinct from '1' or not coalesce(sample_b->>'population' in ('representative','descriptive'),false)
      or not coalesce((sample_b->'filter')?'join',false) then raise exception 'Invalid comparison sample' using errcode='22023'; end if;
   if public.analysis_validate_filter(sample_b->'filter')>24 then raise exception 'Comparison filter complexity limit exceeded' using errcode='22023'; end if;
 end if;
 grouping:=array(select jsonb_array_elements_text(p_config->'groups'));
 chosen:=array(select jsonb_array_elements_text(p_config->'metrics'));
 extended:=p_config?'template' or grouping && array['preflop_action','blind_response','opener_position','open_size','pot_size','spr_band']
   or 'blind_defense_response'=any(chosen)
   or concat(sample_a->'filter',sample_b->'filter') ~ '"field": "(batch|preflop_action|blind_response|opener_position|open_size|pot_size|spr_band|blind_size|small_blind)"';
 compact:=coalesce(p_config->>'summaryProjection'='true' and p_config->>'template'='situation' and sample_b is null
   and grouping <@ array['position','starting','preflop_action','pot','relative','depth','pot_size','showdown','stakes']
   and chosen <@ array['hands','net','bb100']
   and (p_config->>'cashOnly' is distinct from 'true')
   and (sample_a->'filter')::text !~ '"(sequence|not)"[[:space:]]*:'
   and not exists(select 1 from jsonb_path_query(sample_a->'filter','$.**.field') f
      where f#>>'{}' not in ('mode','unit','currency','source','session_id','table_size','position','pot','depth','cohort','relative','flop_players','starting','small_blind','blind_size','occurred_at','preflop_action','pot_size','pot_bb')),false);

 if exists(select 1 from unnest(grouping) g where g is null or g not in ('month','day','source','venue','session_name','stakes','position','starting','depth','pot','texture','street','table_size','cohort','showdown','adjustment_status','coverage','relative','preflop_action','blind_response','opener_position','open_size','pot_size','spr_band','flop_pairing','flop_connected','flop_high','turn_pairing','river_pairing'))
   or exists(select 1 from unnest(chosen) m where m is null or (m not in ('hands','net','average_net','bb100','showdown_net','nonshowdown_net','adjusted','covered_adjustment','average_pot_bb','river_bet_seen','blind_defense_response') and not m=any(public.analysis_rate_keys())))
   or cardinality(chosen)<>(select count(distinct m) from unnest(chosen) m)
   or cardinality(grouping)<>(select count(distinct g) from unnest(grouping) g)
   or (bucket is not null and (bucket not in ('numerator','denominator','negative','excluded','pending') or not coalesce(key=any(chosen),false))) then
   raise exception 'Unsupported report output' using errcode='22023';
 end if;
 with membership as materialized (
   select * from public.analysis_membership(sample_a,sample_b,15000,coalesce(p_config->>'cashOnly'='true',false)) where not extended
   union all
   select * from public.ready_report_membership(sample_a,sample_b,coalesce(p_config->>'cashOnly'='true',false)) where extended and not compact
   union all
   select * from public.ready_profit_membership(sample_a) where compact
 ), selected as not materialized (
   select m.hand_id,m.revision_id,m.facts,coalesce(m.facts->>grouping[1],chr(30)) g1,coalesce(m.facts->>grouping[2],chr(30)) g2,
     s.sample, case when s.sample='a' then sample_a->>'population' else sample_b->>'population' end sample_basis
   from membership m cross join lateral (select 'a' sample where a union all select 'b' where b) s
 ), tally as (
   select s.sample,g.level,g.g1,g.g2,k.metric, metric.unit,count(*) hands,count(*) filter(where metric.observed) qualified,
     sum(metric.n) n,sum(metric.d) d,sum(metric.opportunities) opportunities,
     count(*) filter(where metric.reason='pending') pending,count(*) filter(where metric.reason='failed') failed,
     count(*) filter(where s.facts->>'coverage'<>'complete_import') selective
   from selected s cross join unnest(chosen) k(metric)
   cross join lateral public.analysis_metric(s.facts,k.metric,s.sample_basis) metric
   cross join lateral (select 0 level,null::text g1,null::text g2 union all select 1,s.g1,s.g2 where cardinality(grouping)>0) g
   where not p_rows_only
   group by s.sample,g.level,g.g1,g.g2,k.metric,metric.unit
 ), report_groups as (
   select sample,level,g1,g2,sum(hands) filter(where metric=chosen[1]) hands,
     max(case when metric=chosen[1] then n / case when metric in ('hands','net','adjusted','covered_adjustment','showdown_net','nonshowdown_net') then 1 else nullif(d,0) end end) sort_value,
     jsonb_agg(jsonb_build_object('metric',metric,'unit',unit,'hands',hands,'qualified',qualified,
       'n',n::text,'d',d::text,'opportunities',opportunities::text,'pending',pending,'failed',failed,'selective',selective)
       order by array_position(chosen,metric),unit) metrics
   from tally group by sample,level,g1,g2
 ), group_page as materialized (
   select sample,g1,g2,hands,metrics from report_groups where level=1
   order by sample,case when p_config->>'groupSort'='hands_desc' then hands end desc nulls last,
    case when p_config->>'groupSort'='metric_desc' then sort_value end desc nulls last,g1,g2 limit 401
 ), sorted as (
   select s.*,criterion.reason,case when bucket='numerator' then criterion.anchor else criterion.denominator_anchor end anchor,
    row_number() over(order by
      case when p_config->>'sort'='net_desc' then s.facts->>'unit' end asc nulls last,
      case when p_config->>'sort'='net_asc' then s.facts->>'unit' end asc nulls last,
      case when p_config->>'sort'='net_desc' then (s.facts->>'net')::numeric end desc nulls last,
      case when p_config->>'sort'='net_asc' then (s.facts->>'net')::numeric end asc nulls last,
      case when p_config->>'sort'='date_asc' then s.facts->>'occurred_at' end asc nulls last,
      s.facts->>'occurred_at' desc nulls last,s.hand_id)-1 idx
   from selected s left join lateral public.analysis_metric(s.facts,key,s.sample_basis) criterion on key is not null
   where s.sample=side and (first_group is null or s.g1=first_group) and (second_group is null or s.g2=second_group)
   and (unit_filter is null or criterion.unit=unit_filter)
   and case bucket when 'numerator' then criterion.observed and criterion.n<>0
      when 'denominator' then criterion.observed and criterion.d>0
      when 'negative' then criterion.observed and criterion.d>criterion.n
      when 'pending' then criterion.reason in ('pending','failed')
      when 'excluded' then criterion.reason not in ('pending','failed') else true end
 ), paged as (
   select hand_id,revision_id,idx,anchor,reason,(facts->>'review'='reviewed') reviewed,
     facts->>'native_id' native_hand_id,facts->>'session_name' session_name,facts->>'occurred_at' occurred_at,
     facts-array['_actions','_evidence','notes','players'] as facts
   from sorted order by idx offset p_offset limit p_limit
 )
 select jsonb_build_object('over_limit',(select count(*) from membership)>15000,'generated_at',statement_timestamp(),
   'count_a',(select count(*) from membership where a),'count_b',(select count(*) from membership where b),
   'overlap',(select count(*) from membership where a and b),
   'selective_a',(select count(*) from membership where a and facts->>'coverage'<>'complete_import'),
   'selective_b',(select count(*) from membership where b and facts->>'coverage'<>'complete_import'),
   'pending_a',(select count(*) from membership where a and (facts->>'core_state'='pending' or facts->>'advanced_state'='pending')),
   'pending_b',(select count(*) from membership where b and (facts->>'core_state'='pending' or facts->>'advanced_state'='pending')),
   'total',(select count(*) from sorted),'reviewed',(select count(*) from sorted where facts->>'review'='reviewed'),
   'summaries',coalesce((select jsonb_object_agg(sample,metrics) from report_groups where level=0),'{}'),
   'groups_over_limit',(select count(*) from group_page)>400,
   'groups',case when (select count(*) from group_page)>400 then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(group_page)) from group_page),'[]') end,
   'rows',coalesce((select jsonb_agg(to_jsonb(paged) order by idx) from paged),'[]'))
 into result;
 if result->>'over_limit'='true' then raise exception 'Narrow the report by dates, source, mode or currency (15,000 candidate hands per query)' using errcode='54000'; end if;
 return result;
end;
$$;
