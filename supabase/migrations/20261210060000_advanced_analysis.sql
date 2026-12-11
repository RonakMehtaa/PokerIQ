-- All report inputs are data. Helpers use fixed projections and SQL three-valued logic.
create function public.analysis_board(p_cards text[], p_size integer)
returns jsonb language sql immutable strict set search_path='' as $$
with cards as (
 select left(c,1) r,right(c,1) s,strpos('23456789TJQKA',left(c,1)) rank
 from unnest(p_cards[1:p_size]) c where c is not null and p_size between 3 and 5
), ranks as (select rank,count(*) n from cards group by rank),
stats as (
 select count(*) n,count(distinct r) ranks,count(distinct s) suits,
   count(*) filter(where rank>=9) high,array_agg(r order by rank) r,array_agg(s order by s) s,
   min(rank) lo,max(rank) hi
 from cards
), patterns as (
 select *, (ranks=p_size and (hi-lo=p_size-1 or
   hi=13 and exists(select 1 from generate_series(1,p_size-1) v where not exists(select 1 from ranks where rank=v)) is false)) connected,
   (select max(n) from ranks) max_rank,(select count(*) from ranks where n=2) pairs
 from stats
)
select case when n<>p_size then '{}'::jsonb else jsonb_build_object(
 'cards',p_cards[1:p_size],'ranks',r,'suits',s,'high',high,'pairing',case when ranks<n then 'paired' else 'unpaired' end,
 'connected',case when connected then 'connected' else 'unconnected' end,
 'texture',case suits when 1 then 'monotone' when 2 then 'two-tone' else 'rainbow' end,
 'category',case when p_size<>5 then null when connected and suits=1 then 'straight flush'
   when max_rank=4 then 'four of a kind' when max_rank=3 and pairs=1 then 'full house'
   when suits=1 then 'flush' when connected then 'straight' when max_rank=3 then 'three of a kind'
   when pairs=2 then 'two pair' when pairs=1 then 'pair' else 'high card' end) end
from patterns;
$$;

create function public.analysis_sequence(p_events jsonb,p_steps jsonb,p_consecutive boolean)
returns boolean language plpgsql immutable strict set search_path='' as $$
declare start_at int; i int; step int; e jsonb; target jsonb; n int:=jsonb_array_length(p_events); needed int:=jsonb_array_length(p_steps);
begin
 if n>512 or needed not between 2 and 5 then raise exception 'Invalid action sequence size' using errcode='22023'; end if;
 if n<needed then return false; end if;
 for start_at in 0..(case when p_consecutive then n-needed else 0 end) loop
   step:=0;
   for i in start_at..(case when p_consecutive then start_at+needed-1 else n-1 end) loop
     e:=p_events->i; target:=p_steps->step;
     if e->>0=target->>'street' and (e->>1=target->>'actor' or target->>'actor'='any')
       and (e->>2=target->>'action' or target->>'action'='all_in' and e->>3='true') then
       step:=step+1;
       if step=needed then return true; end if;
     elsif p_consecutive then exit;
     end if;
   end loop;
 end loop;
 return false;
end;
$$;

create function public.analysis_validate_filter(p_node jsonb,p_depth int default 1)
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
     'pot','final_pot','pot_bb','net','result','all_in_eligible','adjustment_status','adjustment','rake','fees','showdown','street','street_action','checked_through_flop','walk')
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

create function public.analysis_matches(p_data jsonb,p_node jsonb,p_depth int default 1)
returns boolean language plpgsql immutable set search_path='' as $$
declare child jsonb; value jsonb; key text:=p_node->>'field'; op text:=p_node->>'op'; vals jsonb:=p_node->'values';
  a text; b text:=vals->>0; c text:=vals->>1; match boolean; result boolean; is_or boolean:=p_node->>'join'='or';
begin
 if p_depth>4 then raise exception 'Invalid match depth' using errcode='22023'; end if;
 if p_node?'join' then
   if jsonb_array_length(p_node->'nodes')>12 then raise exception 'Invalid match group' using errcode='22023'; end if;
   if jsonb_array_length(p_node->'nodes')=0 then return true; end if;
   result:=not is_or;
   for child in select j.value from jsonb_array_elements(p_node->'nodes') j loop
     match:=public.analysis_matches(p_data,child,p_depth+1);
     if is_or then result:=result or match; else result:=result and match; end if;
     exit when (is_or and result is true) or (not is_or and result is false);
   end loop;
   return case when p_node->>'not'='true' then not result else result end;
 end if;
 if p_node?'sequence' then return public.analysis_sequence(nullif(p_data->'_actions','null'),p_node->'sequence',(p_node->>'consecutive')::boolean); end if;
 value:=nullif(p_data->key,'null');
 if op='known' then return value is not null; elsif op='unknown' then return value is null; end if;
 if value is null or (p_node?'unit' and p_node->>'unit' is distinct from p_data->>'unit') then return null; end if;
 a:=value#>>'{}';
 if key='occurred_at' then a:=left(a,10); end if;
 if key in ('starting_stack','remaining','final_pot','net','adjustment','rake','fees') then
   a:=(a::numeric / power(10::numeric,split_part(p_data->>'unit',':',2)::integer))::text;
 end if;
 if op='contains' then return strpos(lower(a),lower(b))>0; end if;
 if key in ('table_size','effective','starting_stack','remaining','spr','dealt','flop_players','turn_players','river_players','final_pot','pot_bb','net','adjustment','rake','fees') or key ~ '_high$' then
   return case op when 'eq' then a::numeric=b::numeric when 'ne' then a::numeric<>b::numeric when 'gt' then a::numeric>b::numeric
     when 'lt' then a::numeric<b::numeric when 'range' then a::numeric between b::numeric and c::numeric end;
 end if;
 if jsonb_typeof(value)='array' then
   match:=value ?| array(select jsonb_array_elements_text(vals));
 else
   if op='range' then return a between b and c; elsif op='gt' then return a>b; elsif op='lt' then return a<b; end if;
   match:=vals ? a;
 end if;
 return case when op in ('ne','not_in') then not match else match end;
end;
$$;

-- Only necessary conditions on inexpensive base fields may narrow the initial scan.
-- An unsupported OR branch makes the whole prefilter permissive.
create function public.analysis_prefilter(p_node jsonb,p_depth int default 1)
returns jsonb language plpgsql immutable set search_path='' as $$
declare node jsonb; matched jsonb; children jsonb:='[]'; join_mode text:=p_node->>'join';
begin
 if p_depth>4 then raise exception 'Invalid prefilter depth' using errcode='22023'; end if;
 if join_mode is null then
   return case when p_node->>'field' in ('occurred_at','source','namespace','mode','currency','table_size','coverage','session_id') then p_node end;
 end if;
 if p_node->>'not'='true' then return null; end if;
 if jsonb_array_length(p_node->'nodes')>12 then raise exception 'Invalid prefilter group' using errcode='22023'; end if;
 for node in select value from jsonb_array_elements(p_node->'nodes') loop
    matched:=public.analysis_prefilter(node,p_depth+1);
    if matched is null and join_mode='or' then return null; end if;
    if matched is not null then children:=children||jsonb_build_array(matched); end if;
 end loop;
 if children='[]' then return null; end if;
 return jsonb_build_object('join',join_mode,'nodes',children);
end;
$$;

-- One row per completed logical hand, on the same active revision as the library and reports.
create view public.analysis_observations with(security_invoker=true) as
select a.hand_id,a.revision_id,
  jsonb_build_object('occurred_at',to_char(a.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'day',(a.occurred_at at time zone 'UTC')::date::text,'month',to_char(a.occurred_at at time zone 'UTC','YYYY-MM'),
   'source',a.source_kind,'namespace',a.namespace,'venue',coalesce(a.observation->'defaults'->>'venue',session.label,a.observed_metadata->>'table'),
   'session_id',a.session_id,'session_name',session.label,'mode',a.mode,'format',coalesce(a.observed_metadata->>'gameFormat',a.observation->'defaults'->>'format'),
   'currency',a.currency,'unit',case when a.currency is not null then a.currency||':'||a.minor_scale else 'chips:'||a.tournament_id end,
   'stakes',(a.small_blind::text||'/'||a.big_blind::text),'table_size',a.capacity,'players',seat_data.players,'hero_id',hero.player_id,'hero',coalesce(identity.alias,identity.source_key),
   'status','complete','coverage',a.coverage,'reconciliation',case when net.n is not null then 'ready' when core.status is null then 'pending'
      when core.status='failed' then 'failed' else 'excluded' end,
   'core_state',coalesce(core.status,'pending'),'advanced_state',coalesce(advanced.status,'pending'),
   'review',case when review.reviewed_at is null then 'unreviewed' else 'reviewed' end,'tags',coalesce(note.tags,array(select jsonb_array_elements_text(coalesce(a.observation->'draft'->'tags','[]')))),
   'notes',nullif(concat_ws(' ',nullif(coalesce(note.body,a.observation->'draft'->>'notes'),''),notes.body),''),
   'hole',case when cards.hero_cards[1] is not null and cards.hero_cards[2] is not null
      then least(cards.hero_cards[1],cards.hero_cards[2])||' '||greatest(cards.hero_cards[1],cards.hero_cards[2]) end,
   'starting',coalesce(ctx.evidence_context->>'starting',card_shape.starting||case card_shape.shape when 'pair' then '' when 'suited' then 's' when 'offsuit' then 'o' end),
   'shape',card_shape.shape,'board',to_jsonb(array_remove(cards.board,null)),'texture',flop.j->'texture','river_category',river.j->'category',
   'position',coalesce(nullif(ctx.evidence_position,'unknown'),hero.position),'relative',nullif(ctx.evidence_context->>'flopPosition','unknown'),
   'depth',nullif(ctx.evidence_context->>'depth','unknown'),'effective',case when seat_data.dealt=2 and hero.dealt_in and hero.starting_stack is not null and seat_data.opponent_stack is not null then
      least(hero.starting_stack,seat_data.opponent_stack)::numeric/nullif(a.big_blind,0) end,
   'starting_stack',hero.starting_stack::text) || jsonb_build_object(
   'remaining',case when ev.valid and ev.flop and hero.starting_stack>=ev.hero_paid then (hero.starting_stack-ev.hero_paid)::text end,
   'spr',case when ev.valid and ev.flop and seat_data.dealt=2 and hero.dealt_in and hero.starting_stack>=ev.hero_paid and seat_data.opponent_stack>=ev.opp_paid then
      least(hero.starting_stack-ev.hero_paid,seat_data.opponent_stack-ev.opp_paid)/nullif(ev.hero_paid+ev.opp_paid,0) end,
   'dealt',seat_data.dealt,'flop_players',ctx.evidence_context->'flopPlayers',
   'turn_players',case when ev.valid and ev.turn and seat_data.dealt is not null then seat_data.dealt-ev.folded_turn end,
   'river_players',case when ev.valid and ev.river and seat_data.dealt is not null then seat_data.dealt-ev.folded_river end,
   'cohort',nullif(ctx.evidence_context->>'flopCohort','unknown'),'pot',nullif(ctx.evidence_context->>'pot','unknown'),
   'final_pot',pots.gross::text,'pot_bb',pots.gross/nullif(a.big_blind,0),'net',net.n::text,'blind',a.big_blind::text,
   'result',case when net.n>0 then 'winning' when net.n<0 then 'losing' when net.n=0 then 'break-even' end,
   'all_in_eligible',case when run.status='ready' then 'yes' when run.status='excluded' or
      run.status is null and not coalesce(ev.all_in,false) then 'no' end,
   'adjustment_status',case when run.status='ready' and award.net is null then 'noncontender' when run.status='ready' and net.n is null then 'awaiting_net'
     when run.status='ready' and net.n<>award.net then 'excluded' when run.status is not null then run.status when ev.all_in then 'pending' else 'ordinary' end,
   'adjustment_reason',run.reason,'adjustment',(award.delta_micro/1000000)::text,
   'adjusted',case when net.n is not null then (net.n+coalesce(award.delta_micro/1000000,0))::text end,
   'rake',pots.rake::text,'fees',pots.fees::text,'showdown',case when sd.n>0 then 'showdown' when sd.n=0 then 'no-showdown' end,
   'street',case when ev.river then 'river' when ev.turn then 'turn' when ev.flop then 'flop' when ev.preflop then 'preflop' end,
   'street_action',case when ev.valid and a.hero_seat is not null then coalesce(ev.hero_actions,'[]') end,
   'checked_through_flop',case when ev.valid and ev.flop then case when ev.flop_checks>0 and ev.flop_nonchecks=0 and ev.turn_bet then 'yes' else 'no' end end,
   'walk',case when ev.valid and ev.preflop and a.hero_seat is not null then case when not ev.flop and ev.hero_bb and ev.preflop_nonfold=0 and ev.preflop_folds>0
      then 'yes' else 'no' end end,
   'native_id',hand.native_hand_id,'_actions',case when ev.valid and a.hero_seat is not null then coalesce(ev.actions,'[]') end,
   '_evidence',coalesce(evidence.j,'{}')) ||
  (select coalesce(jsonb_object_agg(b.street||'_'||item.key,item.value),'{}')
   from (values ('flop',flop.j),('turn',turn.j),('river',river.j)) b(street,j)
   cross join lateral jsonb_each(b.j) item where item.key in ('cards','ranks','suits','pairing','connected','high')) ||
  coalesce(evidence.filters,'{}') ||
  case when response.kind is not null then jsonb_build_object('e:call_three_bet',
    jsonb_build_array('opportunity',case when response.kind='call' then 'positive' when response.kind in ('fold','raise') then 'negative' end))
    else '{}'::jsonb end facts,
  jsonb_build_object('occurred_at',(a.occurred_at at time zone 'UTC')::date::text,
    'source',a.source_kind,'namespace',a.namespace,'mode',a.mode,'currency',a.currency,
    'table_size',a.capacity,'coverage',a.coverage,'session_id',a.session_id) basic_facts
from public.statistics_active_hands a
join public.hand_revisions r on (r.owner_id,r.id)=(a.owner_id,a.revision_id)
join public.hands hand on (hand.owner_id,hand.id)=(a.owner_id,a.hand_id)
left join public.sessions session on (session.owner_id,session.id)=(a.owner_id,a.session_id)
left join public.user_notes note on (note.owner_id,note.hand_id)=(a.owner_id,a.hand_id) and note.player_id is null
left join public.hand_seats hero on (hero.owner_id,hero.revision_id,hero.seat_index)=(a.owner_id,a.revision_id,a.hero_seat)
left join public.player_identities identity on (identity.owner_id,identity.id)=(a.owner_id,hero.player_id)
left join public.hand_study_reviews review on (review.owner_id,review.revision_id)=(a.owner_id,a.revision_id)
left join public.calculation_versions cv on cv.owner_id=a.owner_id and cv.calculation_key='core_statistics' and cv.version='core-nlhe-1'
left join public.calculation_versions av on av.owner_id=a.owner_id and av.calculation_key='core_statistics' and av.version='advanced-nlhe-1'
left join public.metric_revision_runs core on (core.owner_id,core.revision_id,core.calculation_version_id)=(a.owner_id,a.revision_id,cv.id)
left join public.metric_revision_runs advanced on (advanced.owner_id,advanced.revision_id,advanced.calculation_version_id)=(a.owner_id,a.revision_id,av.id)
left join public.metric_evidence ctx on (ctx.owner_id,ctx.revision_id,ctx.seat_index,ctx.calculation_version_id)=(a.owner_id,a.revision_id,a.hero_seat,av.id)
 and ctx.metric_key='advanced_context' and ctx.opportunity_key='player-hand' and advanced.status='ready'
left join public.all_in_runs run on (run.owner_id,run.revision_id,run.engine,run.definition)=(a.owner_id,a.revision_id,'nlhe-equity-1','all-in-nlhe-1')
left join lateral (
 select string_agg(n.body,' ' order by n.id) body from public.hand_study_notes n where (n.owner_id,n.revision_id)=(a.owner_id,a.revision_id)
) notes on true
left join lateral (
 select jsonb_agg(distinct s.player_id) filter(where s.player_id is not null) players,
  case when bool_and(s.dealt_in is not null) then count(*) filter(where s.dealt_in) end dealt,
  max(s.starting_stack) filter(where s.dealt_in and s.seat_index<>a.hero_seat) opponent_stack
 from public.hand_seats s where (s.owner_id,s.revision_id)=(a.owner_id,a.revision_id)
) seat_data on true
left join lateral (
 select count(*)>0 and count(*)<=512 and coalesce(bool_and(e.kind not in ('post','bet','raise','call','all_in') or e.contributed is not null),false)
   and not exists(select 1 from public.import_diagnostics d where d.owner_id=a.owner_id and d.source_record_id=r.source_record_id
     and d.code in ('unrecognized_line','street_gap','unknown_contribution','missing_blind_posts'))
   and max(e.sequence)-min(e.sequence)+1=count(*)
   and bool_or(e.street='preflop' and e.kind='post' and e.forced_bet='small_blind')
   and bool_or(e.street='preflop' and e.kind='post' and e.forced_bet='big_blind') valid,
   bool_or(e.street='flop' and e.kind='deal') flop,bool_or(e.street='turn' and e.kind='deal') turn,
   bool_or(e.street='river' and e.kind='deal') river,bool_or(e.street='preflop') preflop,
   count(distinct e.seat_index) filter(where e.kind='fold' and e.street in ('preflop','flop')) folded_turn,
   count(distinct e.seat_index) filter(where e.kind='fold' and e.street in ('preflop','flop','turn')) folded_river,
   count(*) filter(where e.kind='check' and e.street='flop') flop_checks,
   count(*) filter(where e.kind in ('bet','call','raise','fold','all_in') and e.street='flop') flop_nonchecks,
   bool_or(e.kind='bet' and e.street='turn') turn_bet,
   bool_or(e.kind='post' and e.forced_bet='big_blind' and e.seat_index=a.hero_seat) hero_bb,
   count(*) filter(where e.kind in ('check','bet','call','raise','all_in') and e.street='preflop') preflop_nonfold,
   count(*) filter(where e.kind='fold' and e.street='preflop') preflop_folds,
   coalesce(sum(coalesce(e.contributed,0)-coalesce(e.returned,0)) filter(where e.street='preflop' and e.seat_index=a.hero_seat),0) hero_paid,
   coalesce(sum(coalesce(e.contributed,0)-coalesce(e.returned,0)) filter(where e.street='preflop' and e.seat_index<>a.hero_seat),0) opp_paid,
   bool_or(e.kind='all_in' or e.all_in) or
      (count(*) filter(where e.contributed is not null)>0 and public.all_in_candidate(a.owner_id,a.revision_id)) all_in,
   jsonb_agg(jsonb_build_array(e.street,case when e.seat_index=a.hero_seat then 'hero' else 'opponent' end,e.kind,coalesce(e.all_in,false)) order by e.sequence)
     filter(where e.kind in ('check','bet','call','raise','fold','all_in')) actions,
   jsonb_agg(distinct (e.street::text||':'||e.kind::text)) filter(where e.seat_index=a.hero_seat and e.kind in ('check','bet','call','raise','fold','all_in')) ||
     case when bool_or(coalesce(e.all_in,false) and e.seat_index=a.hero_seat) then
       coalesce(jsonb_agg(distinct (e.street::text||':all_in')) filter(where e.all_in and e.seat_index=a.hero_seat),'[]') else '[]' end hero_actions
 from public.hand_events e where (e.owner_id,e.revision_id)=(a.owner_id,a.revision_id)
) ev on true
left join lateral (
 select case when bool_and(p.gross is not null) then sum(p.gross) end gross,
   case when bool_and(p.rake is not null) then sum(p.rake) end rake,
   case when bool_and(p.fees is not null) then sum(p.fees) end fees
 from public.pots p where (p.owner_id,p.revision_id)=(a.owner_id,a.revision_id)
) pots on true
left join lateral (
 with rows as (
   select case
      when e.metric_key in ('call_cbet','raise_cbet','fold_check_raise') then array[e.metric_key,e.metric_key||'_street']
      else array[e.metric_key] end keys,
    e.numerator n,e.denominator d,e.opportunities o,e.supporting_sequences[1] anchor,
    (e.eligibility='eligible' and e.exclusion_reason is null) eligible,e.exclusion_reason reason,e.evidence_context->>'street' street
   from public.metric_evidence e
   where (e.owner_id,e.revision_id,e.seat_index)=(a.owner_id,a.revision_id,a.hero_seat) and e.metric_key<>'advanced_context'
   and ((core.status='ready' and e.calculation_version_id=cv.id) or (advanced.status='ready' and e.calculation_version_id=av.id
     and e.metric_key not in ('vpip','pfr','three_bet','four_bet','cold_four_bet','fold_to_three_bet','fold_to_three_bet_opener','fold_to_three_bet_other','net','bb100','average_net')))
 ), tallies as (
   select k.key,sum(n) filter(where eligible) n,sum(d) filter(where eligible) d,sum(o) filter(where eligible) o,
    min(anchor) filter(where eligible and n<>0) anchor,min(anchor) filter(where eligible) denominator_anchor,
    array_agg(distinct reason) filter(where reason is not null) reasons,
    array_agg(distinct coalesce(case when right(k.key,7)='_street' then street||':' end,'')||'positive') filter(where eligible and n>0) pos,
    array_agg(distinct coalesce(case when right(k.key,7)='_street' then street||':' end,'')||'negative') filter(where eligible and n=0 and d>0) neg,
    array_agg(distinct coalesce(case when right(k.key,7)='_street' then street||':' end,'')||'opportunity') filter(where eligible and o>0) opp
   from rows cross join lateral unnest(keys) k(key) group by k.key
 )
 select jsonb_object_agg(key,jsonb_build_object('n',n::text,'d',d::text,'o',o::text,'anchor',anchor,'denominator_anchor',denominator_anchor,'reasons',to_jsonb(reasons))) j,
   jsonb_object_agg('e:'||key,case when o>0 or n is not null then to_jsonb(coalesce(pos,'{}')||coalesce(neg,'{}')||coalesce(opp,'{}')) end) filters
 from tallies
) evidence on true
left join public.hand_events response on (response.owner_id,response.revision_id,response.sequence) =
 (a.owner_id,a.revision_id, (evidence.j->'fold_to_three_bet'->>'denominator_anchor')::integer)
 and response.seat_index=a.hero_seat
left join lateral (select (evidence.j->'net'->>'n')::numeric n) net on true
left join lateral (select (evidence.j->'showdowns'->>'n')::numeric n) sd on true
left join public.all_in_awards award on (award.owner_id,award.revision_id,award.engine,award.definition,award.seat,award.net)
  =(run.owner_id,run.revision_id,run.engine,run.definition,a.hero_seat,net.n)
left join lateral (
 select array[max(card) filter(where seat_index=a.hero_seat and slot=1),max(card) filter(where seat_index=a.hero_seat and slot=2)] hero_cards,
   array[max(card) filter(where runout=0 and slot=1),max(card) filter(where runout=0 and slot=2),max(card) filter(where runout=0 and slot=3),
     max(card) filter(where runout=0 and slot=4),max(card) filter(where runout=0 and slot=5)] board
 from public.observed_cards c where (c.owner_id,c.revision_id)=(a.owner_id,a.revision_id)
) cards on true
left join lateral (
 select case when cards.hero_cards[1] is not null and cards.hero_cards[2] is not null then
   case when strpos('23456789TJQKA',left(cards.hero_cards[1],1))>=strpos('23456789TJQKA',left(cards.hero_cards[2],1))
     then left(cards.hero_cards[1],1)||left(cards.hero_cards[2],1) else left(cards.hero_cards[2],1)||left(cards.hero_cards[1],1) end end starting,
   case when cards.hero_cards[1] is not null and cards.hero_cards[2] is not null then
     case when left(cards.hero_cards[1],1)=left(cards.hero_cards[2],1) then 'pair'
       when right(cards.hero_cards[1],1)=right(cards.hero_cards[2],1) then 'suited' else 'offsuit' end end shape
) card_shape on true
left join lateral (select public.analysis_board(cards.board,3) j) flop on true
left join lateral (select public.analysis_board(cards.board,4) j) turn on true
left join lateral (select public.analysis_board(cards.board,5) j) river on true
where a.owner_id=(select auth.uid()) and r.status='complete' and r.sealed;

create function public.analysis_metric(p_facts jsonb,p_key text,p_sample text)
returns table(unit text,n numeric,d numeric,opportunities numeric,observed boolean,reason text,anchor integer,denominator_anchor integer)
language sql immutable set search_path='' as $$
with inputs as (
 select (p_facts->>'net')::numeric net,(p_facts->>'blind')::numeric blind,p_facts->>'showdown' showdown,
   p_facts->'_evidence'->p_key evidence,
   p_key in ('vpip','pfr','three_bet','cbet_flop','wtsd') rate,
   p_key in ('net','average_net','showdown_net','nonshowdown_net','adjusted','covered_adjustment') financial,
   case when p_key in ('cbet_flop','wtsd') then p_facts->>'advanced_state' else p_facts->>'core_state' end state
), qualified as (
 select *,case
   when p_key='hands' then 1
   when rate and p_sample='representative' and p_facts->>'coverage'<>'complete_import' then null
   when rate then (evidence->>'n')::numeric
   when p_key='bb100' and p_facts->>'mode'='cash' then net/nullif(blind,0)
   when p_key in ('net','average_net') then net
   when p_key='showdown_net' and showdown='showdown' or p_key='nonshowdown_net' and showdown='no-showdown' then net
   when p_key='adjusted' then (p_facts->>'adjusted')::numeric
   when p_key='covered_adjustment' then (p_facts->>'adjustment')::numeric end val
 from inputs
)
select case when financial then p_facts->>'unit' when rate then 'rate' when p_key='bb100' then 'bb100' else 'hands' end,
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

-- Bounds apply to all callers, including clients invoking the RPC directly.
create function public.analysis_report(p_config jsonb,p_offset int default 0,p_limit int default 24,p_drill jsonb default '{}',p_rows_only boolean default false)
returns jsonb language plpgsql stable security invoker set search_path='' set jit=off set work_mem='16MB' as $$
declare
 sample_a jsonb:=p_config->'sample'; sample_b jsonb:=p_config->'compare';
 grouping text[]; chosen text[]; bucket text:=p_drill->>'bucket'; key text:=p_drill->>'metric';
 first_group text:=p_drill->>'first'; second_group text:=p_drill->>'second'; unit_filter text:=p_drill->>'unit';
 side text:=coalesce(p_drill->>'sample','a'); result jsonb; basic_a jsonb; basic_b jsonb;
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
 if exists(select 1 from unnest(grouping) g where g is null or g not in ('month','day','source','venue','session_name','stakes','position','starting','depth','pot','texture','street','table_size','cohort','showdown','adjustment_status','coverage'))
   or exists(select 1 from unnest(chosen) m where m is null or m not in ('hands','net','average_net','bb100','vpip','pfr','three_bet','cbet_flop','wtsd','showdown_net','nonshowdown_net','adjusted','covered_adjustment'))
   or cardinality(chosen)<>(select count(distinct m) from unnest(chosen) m)
   or cardinality(grouping)<>(select count(distinct g) from unnest(grouping) g)
   or (bucket is not null and (bucket not in ('numerator','denominator','excluded','pending') or not coalesce(key=any(chosen),false))) then
   raise exception 'Unsupported report output' using errcode='22023';
 end if;
 basic_a:=public.analysis_prefilter(sample_a->'filter');
 if sample_b is not null then basic_b:=public.analysis_prefilter(sample_b->'filter'); end if;
 -- Cap the candidate superset. A broad query fails explicitly instead of returning partial totals.
 with population as not materialized (
   select hand_id,revision_id,facts from public.analysis_observations
   where basic_a is null or public.analysis_matches(basic_facts,basic_a) is true
     or (sample_b is not null and (basic_b is null or public.analysis_matches(basic_facts,basic_b) is true))
   limit 15001
 ), membership as materialized (
   select p.*,public.analysis_matches(facts,sample_a->'filter') is true a,
     case when sample_b is not null then public.analysis_matches(facts,sample_b->'filter') is true else false end b
   from population p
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
revoke all on public.analysis_observations from public,anon,authenticated;
grant select on public.analysis_observations to authenticated;
revoke all on function public.analysis_board(text[],int),public.analysis_sequence(jsonb,jsonb,boolean),
 public.analysis_validate_filter(jsonb,int),public.analysis_prefilter(jsonb,int),public.analysis_matches(jsonb,jsonb,int),public.analysis_metric(jsonb,text,text),
 public.analysis_report(jsonb,int,int,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.analysis_board(text[],int),public.analysis_sequence(jsonb,jsonb,boolean),
 public.analysis_validate_filter(jsonb,int),public.analysis_prefilter(jsonb,int),public.analysis_matches(jsonb,jsonb,int),public.analysis_metric(jsonb,text,text),
 public.analysis_report(jsonb,int,int,jsonb,boolean) to authenticated;

-- Remap scoped filter references in the existing archive restore, alongside the linked records.
create function poker_private.analysis_archive_filter(p_job uuid,p_filter jsonb)
returns jsonb language plpgsql volatile set search_path='' as $$
declare node jsonb; source text; dest uuid; vals jsonb:='[]'; target_kind text;
begin
 if p_filter?'join' then
   for node in select value from jsonb_array_elements(p_filter->'nodes') loop
     vals:=vals||jsonb_build_array(poker_private.analysis_archive_filter(p_job,node));
   end loop;
   return jsonb_set(p_filter,'{nodes}',vals);
 end if;
 target_kind:=case p_filter->>'field' when 'session_id' then 'sessions' when 'hero_id' then 'player_identities' when 'players' then 'player_identities' end;
 if target_kind is null then return p_filter; end if;
 for source in select value from jsonb_array_elements_text(p_filter->'values') loop
   select target_id into dest from poker_private.archive_links where owner_id=auth.uid() and job_id=p_job and
      archive_links.kind=target_kind and source_id::text=source;
   vals:=vals||jsonb_build_array(coalesce(dest::text,source));
 end loop;
 return jsonb_set(p_filter,'{values}',vals);
end;
$$;
alter function poker_private.archive_store(uuid,text,jsonb) rename to archive_store_before_analysis;
create function poker_private.archive_store(p_job uuid,p_kind text,p_row jsonb)
returns text language plpgsql set search_path='' as $$
declare sample_key text; f jsonb;
begin
 if p_kind='saved_report_definitions' and p_row->>'definition_version'='1'
    and p_row->'definition'->>'kind' in ('report','search') then
   foreach sample_key in array array['sample','compare'] loop
     f:=p_row #> array['definition',sample_key,'filter'];
     if f is not null then
       begin
         perform public.analysis_validate_filter(f);
       exception when invalid_parameter_value then
         -- Preserve obsolete configurations so they can be exported or deleted.
         continue;
       end;
       p_row:=jsonb_set(p_row,array['definition',sample_key,'filter'],poker_private.analysis_archive_filter(p_job,f));
     end if;
   end loop;
 end if;
 return poker_private.archive_store_before_analysis(p_job,p_kind,p_row);
end;
$$;
revoke all on function poker_private.archive_store(uuid,text,jsonb),poker_private.analysis_archive_filter(uuid,jsonb) from public,anon,authenticated;
