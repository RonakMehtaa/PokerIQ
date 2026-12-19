-- First-class session and calendar membership for the shared analytical scope.
create or replace function public.poker_latest_analytical_session()
returns uuid language sql stable security invoker set search_path='' as $$
select s.id from public.sessions s where s.owner_id=(select auth.uid()) and s.ended_at is not null
order by s.ended_at desc,s.started_at desc nulls last,s.id desc limit 1
$$;
revoke all on function public.poker_latest_analytical_session() from public,anon;
grant execute on function public.poker_latest_analytical_session() to authenticated;

create or replace function public.statistics_population(p_version text,p_filters jsonb)
returns table(owner_id uuid,hand_id uuid,revision_id uuid,seat_index smallint,player_id uuid,coverage text,
  state text,version_id uuid,currency text,minor_scale smallint,tournament_id uuid,big_blind bigint)
language sql stable security invoker set search_path='' as $$
select distinct on(a.hand_id,s.player_id) a.owner_id,a.hand_id,a.revision_id,s.seat_index,s.player_id,a.coverage,
  coalesce(run.status,'pending'),v.id,a.currency,a.minor_scale,a.tournament_id,a.big_blind
from public.statistics_active_hands a
join public.hand_seats s on (s.owner_id,s.revision_id)=(a.owner_id,a.revision_id) and s.player_id is not null
left join public.calculation_versions v on v.owner_id=a.owner_id and v.calculation_key='core_statistics' and v.version=p_version
left join public.metric_revision_runs run on (run.owner_id,run.revision_id,run.calculation_version_id)=(a.owner_id,a.revision_id,v.id)
where a.owner_id=(select auth.uid())
  and (p_filters->>'includeIncompleteImports'='true'
    or not (a.source_kind='import' and a.coverage in ('partial_import','partial_manual')))
  and case coalesce(p_filters->>'player','hero')
    when 'hero' then s.seat_index=a.hero_seat
    when 'all' then true else s.player_id::text=p_filters->>'player' end
  and (p_filters->>'mode' is null or a.mode::text=p_filters->>'mode')
  and (p_filters->>'source' is null or a.source_kind=p_filters->>'source')
  and (p_filters->>'currency' is null or a.currency=p_filters->>'currency')
  and (p_filters->>'scopeUnit' is null or p_filters->>'scopeUnit'=case when a.currency is not null
    then a.currency||':'||a.minor_scale else 'chips:'||a.tournament_id end)
  and (p_filters->>'small' is null or a.small_blind::text=p_filters->>'small')
  and (p_filters->>'big' is null or a.big_blind::text=p_filters->>'big')
  and case when p_filters ? 'batch' then a.hand_id in (
    select sr.hand_id from public.import_batch_files f
    join public.import_file_records fr on (fr.owner_id,fr.file_id)=(f.owner_id,f.id)
    join public.source_records sr on (sr.owner_id,sr.id)=(fr.owner_id,fr.source_record_id)
    where f.owner_id=(select auth.uid()) and f.batch_id=(p_filters->>'batch')::uuid
      and fr.status in ('accepted','partial','duplicate','rejected') and sr.hand_id is not null
  ) else true end
  and case when p_filters->>'undated'='true' then a.occurred_at is null
    when p_filters->>'undated'='include' and a.occurred_at is null then true
    else (p_filters->>'from' is null or coalesce(a.occurred_at,public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp') at time zone 'UTC')>=(p_filters->>'from')::timestamptz)
      and (p_filters->>'through' is null or coalesce(a.occurred_at,public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp') at time zone 'UTC')<(p_filters->>'through')::timestamptz) end
  and case
    when p_filters ? 'sessions' then a.session_id::text=any(string_to_array(p_filters->>'sessions',','))
    when p_filters->>'sessionScope'='latest' then a.session_id=(select public.poker_latest_analytical_session())
    else p_filters->>'session' is null or a.session_id::text=p_filters->>'session' end
  and (p_filters->>'heroIdentity' is null or exists (
    select 1 from public.hand_seats hs where (hs.owner_id,hs.revision_id,hs.seat_index)=(a.owner_id,a.revision_id,a.hero_seat)
    and hs.player_id::text=p_filters->>'heroIdentity'
  ))
  and (p_filters->>'coverage' is null or a.coverage=p_filters->>'coverage')
  and (p_filters->>'capacity' is null or a.capacity::text=p_filters->>'capacity')
  and (p_filters->>'position' is null or coalesce((
    select evidence_position from public.metric_evidence e
    where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(a.owner_id,a.revision_id,s.seat_index,v.id)
      and e.metric_key='hands'
  ),s.position,'unknown')=p_filters->>'position')
order by a.hand_id,s.player_id,(s.seat_index=a.hero_seat) desc nulls last,s.seat_index
$$;

create or replace function public.analysis_prefilter(p_node jsonb,p_depth int default 1)
returns jsonb language plpgsql immutable set search_path='' as $$
declare node jsonb; matched jsonb; children jsonb:='[]'; join_mode text:=p_node->>'join';
begin
 if p_depth>4 then raise exception 'Invalid prefilter depth' using errcode='22023'; end if;
 if join_mode is null then
   return case when p_node->>'field' in ('scope_day','latest_session','occurred_at','source','namespace','mode','currency','table_size','coverage','session_id') then p_node end;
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
   field in ('scope_day','latest_session','occurred_at','source','namespace','venue','session_id','session_name','mode','format','currency','stakes','table_size',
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
     or (field in ('occurred_at','scope_day') and v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
     then raise exception 'Invalid filter value' using errcode='22023'; end if;
 end loop;
 return 1;
end;
$$;

create or replace view public.analysis_observations with(security_invoker=true) as
select a.hand_id,a.revision_id,
  jsonb_build_object('scope_day',coalesce(a.occurred_at at time zone 'UTC',public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp'))::date::text,'latest_session',case when a.session_id=(select public.poker_latest_analytical_session()) then 'yes' end,'occurred_at',to_char(a.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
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
  jsonb_build_object('scope_day',coalesce(a.occurred_at at time zone 'UTC',public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp'))::date::text,'latest_session',case when a.session_id=(select public.poker_latest_analytical_session()) then 'yes' end,'occurred_at',(a.occurred_at at time zone 'UTC')::date::text,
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

create or replace function public.ready_profit_membership(p_sample jsonb)
returns table(hand_id uuid,revision_id uuid,facts jsonb,a boolean,b boolean)
language sql stable security invoker set search_path='' set jit=off as $$
with filter_spec as materialized (
  select public.analysis_prefilter(p_sample->'filter') basic
), scoped as materialized (
  select a.*,jsonb_build_object('scope_day',coalesce(a.occurred_at at time zone 'UTC',public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp'))::date::text,'latest_session',case when a.session_id=(select public.poker_latest_analytical_session()) then 'yes' end,'occurred_at',(a.occurred_at at time zone 'UTC')::date::text,
    'source',a.source_kind,'namespace',a.namespace,'mode',a.mode,'currency',a.currency,
    'table_size',a.capacity,'coverage',a.coverage,'session_id',a.session_id) basics
  from public.statistics_active_hands a join public.hand_revisions r
    on (r.owner_id,r.id)=(a.owner_id,a.revision_id)
  cross join filter_spec f
  where a.owner_id=(select auth.uid()) and r.status='complete' and r.sealed
    and (f.basic is null or public.analysis_matches(jsonb_build_object(
      'scope_day',coalesce(a.occurred_at at time zone 'UTC',public.poker_recorded_clock(a.observed_metadata->>'sourceTimestamp'))::date::text,'latest_session',case when a.session_id=(select public.poker_latest_analytical_session()) then 'yes' end,'occurred_at',(a.occurred_at at time zone 'UTC')::date::text,'source',a.source_kind,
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

-- The comparison needs a small, fixed set of evidence tallies. Match shared
-- scope before reading seat evidence and reuse the report's exact aggregation.
create or replace function public.poker_comparison_membership(p_a jsonb,p_b jsonb,p_cash boolean)
returns table(hand_id uuid,revision_id uuid,facts jsonb,a boolean,b boolean)
language sql stable security invoker set search_path='' set jit=off as $$
with scope as materialized (
 select p_a->'filter' fa,p_b->'filter' fb,
   concat(p_a->'filter',p_b->'filter')~'"field": "batch"' needs_batch,
   (select j->'values' from jsonb_array_elements(p_a#>'{filter,nodes}') j
    where p_a#>>'{filter,join}'='and' and p_a#>>'{filter,not}' is distinct from 'true' and j->>'field'='scope_day' and j->>'op'='range' limit 1) dates_a,
   (select j->'values' from jsonb_array_elements(p_b#>'{filter,nodes}') j
    where p_b#>>'{filter,join}'='and' and p_b#>>'{filter,not}' is distinct from 'true' and j->>'field'='scope_day' and j->>'op'='range' limit 1) dates_b,
   (select j->'values' from jsonb_array_elements(p_a#>'{filter,nodes}') j
    where p_a#>>'{filter,join}'='and' and p_a#>>'{filter,not}' is distinct from 'true' and j->>'field'='session_id' and j->>'op' in ('eq','in') limit 1) ids_a,
   (select j->'values' from jsonb_array_elements(p_b#>'{filter,nodes}') j
    where p_b#>>'{filter,join}'='and' and p_b#>>'{filter,not}' is distinct from 'true' and j->>'field'='session_id' and j->>'op' in ('eq','in') limit 1) ids_b
), narrowed as materialized (
 select x.*,recorded.scope_date from public.statistics_active_hands x
 join public.hand_revisions r on (r.owner_id,r.id)=(x.owner_id,x.revision_id) and r.status='complete' and r.sealed
 cross join scope
 cross join lateral (
   select coalesce(x.occurred_at at time zone 'UTC',public.poker_recorded_clock(x.observed_metadata->>'sourceTimestamp'))::date::text as scope_date
 ) recorded
 where x.owner_id=(select auth.uid()) and (not p_cash or x.mode='cash')
   and ((scope.dates_a is null or recorded.scope_date between scope.dates_a->>0 and scope.dates_a->>1)
     and (scope.ids_a is null or scope.ids_a ? x.session_id::text)
     or scope.fb is not null
     and (scope.dates_b is null or recorded.scope_date between scope.dates_b->>0 and scope.dates_b->>1)
     and (scope.ids_b is null or scope.ids_b ? x.session_id::text))
), picked as materialized (
 select x.*,hero.position,base.j,matched.ma,matched.mb
 from narrowed x
 left join public.hand_seats hero on (hero.owner_id,hero.revision_id,hero.seat_index)=(x.owner_id,x.revision_id,x.hero_seat)
 cross join scope
 left join lateral (
   select jsonb_agg(distinct f.batch_id) ids
   from public.source_records sr
   join public.import_file_records fr on (fr.owner_id,fr.source_record_id)=(sr.owner_id,sr.id)
   join public.import_batch_files f on (f.owner_id,f.id)=(fr.owner_id,fr.file_id)
   where scope.needs_batch and sr.owner_id=x.owner_id and sr.hand_id=x.hand_id
    and fr.status in ('accepted','partial','duplicate')
   offset 0
 ) batches on true
 cross join lateral (
   select jsonb_build_object('scope_day',x.scope_date,
     'occurred_at',to_char(x.occurred_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
     'latest_session',case when x.session_id=(select public.poker_latest_analytical_session()) then 'yes' end,
     'session_id',x.session_id,'hero_id',hero.player_id,'batch',coalesce(batches.ids,'[]'),
     'mode',x.mode,'source',x.source_kind,'currency',x.currency,'coverage',x.coverage,
     'unit',case when x.currency is not null then x.currency||':'||x.minor_scale else 'chips:'||x.tournament_id end,
     'table_size',x.capacity,'stakes',x.small_blind::text||'/'||x.big_blind::text,
     'small_blind',x.small_blind::text,'blind_size',x.big_blind::text,'blind',x.big_blind::text) j
   offset 0
 ) base
 cross join lateral (
   select public.analysis_matches(base.j,scope.fa) is true ma,
     scope.fb is not null and public.analysis_matches(base.j,scope.fb) is true mb
   offset 0
 ) matched
 where matched.ma or matched.mb
 limit 15001
)
select p.hand_id,p.revision_id,p.j||jsonb_build_object(
   'native_id',h.native_hand_id,'session_name',s.label,'position',coalesce(nullif(ctx.evidence_position,'unknown'),p.position),
   'depth',nullif(ctx.evidence_context->>'depth','unknown'),'net',e.items->'net'->>'n',
   'adjusted',case when e.items->'net'->>'n' is not null then
      ((e.items->'net'->>'n')::numeric+coalesce(award.delta_micro/1000000,0))::text end,
   'adjustment',(award.delta_micro/1000000)::text,
   'adjustment_status',case
     when ar.status='ready' and award.net is null then 'excluded'
     when ar.status is not null then ar.status
     when exists(select 1 from public.hand_events he
          where (he.owner_id,he.revision_id)=(p.owner_id,p.revision_id) and (he.kind='all_in' or he.all_in)) then 'pending'
     else 'ordinary' end,
   'preflop_action',null,
   'blind_response',case
     when coalesce((e.items->'sb_raise_steal'->>'n')::numeric,(e.items->'bb_raise_steal'->>'n')::numeric)>0 then 'raise'
     when coalesce((e.items->'sb_call_steal'->>'n')::numeric,(e.items->'bb_call_steal'->>'n')::numeric)>0 then 'call'
     when coalesce((e.items->'sb_fold_steal'->>'n')::numeric,(e.items->'bb_fold_steal'->>'n')::numeric)>0 then 'fold' end,
   'showdown',case when (e.items->'showdowns'->>'n')::numeric>0 then 'showdown'
     when (e.items->'showdowns'->>'n')::numeric=0 then 'no-showdown' end,
   '_evidence',coalesce(e.items,'{}'),'core_state',coalesce(c.status,'pending'),'advanced_state',coalesce(v.status,'pending')
 ),p.ma,p.mb
from picked p
join public.hands h on (h.owner_id,h.id)=(p.owner_id,p.hand_id)
left join public.sessions s on (s.owner_id,s.id)=(p.owner_id,p.session_id)
left join public.calculation_versions cv on cv.owner_id=p.owner_id and cv.calculation_key='core_statistics' and cv.version='core-nlhe-1'
left join public.calculation_versions av on av.owner_id=p.owner_id and av.calculation_key='core_statistics' and av.version='advanced-nlhe-1'
left join public.metric_revision_runs c on (c.owner_id,c.revision_id,c.calculation_version_id)=(p.owner_id,p.revision_id,cv.id)
left join public.metric_revision_runs v on (v.owner_id,v.revision_id,v.calculation_version_id)=(p.owner_id,p.revision_id,av.id)
left join public.metric_evidence ctx on (ctx.owner_id,ctx.revision_id,ctx.seat_index,ctx.calculation_version_id)=(p.owner_id,p.revision_id,p.hero_seat,av.id)
 and ctx.metric_key='advanced_context' and ctx.opportunity_key='player-hand' and v.status='ready'
left join lateral (
 select jsonb_object_agg(k,jsonb_build_object('n',n::text,'d',d::text,'o',o::text,'anchor',anchor,'denominator_anchor',eligible_anchor)) items
 from (
   select m.metric_key k,sum(m.numerator) n,sum(m.denominator) d,sum(m.opportunities) o,
     min(m.supporting_sequences[1]) filter(where m.numerator<>0) anchor,min(m.supporting_sequences[1]) eligible_anchor
   from (values (cv.id,c.status,array['net','vpip','pfr','three_bet','fold_to_three_bet','afq']),
                (av.id,v.status,array['rfi','cold_call','sb_raise_steal','bb_raise_steal','sb_call_steal','bb_call_steal',
                   'sb_fold_steal','bb_fold_steal','cbet_flop','wtsd','wsd','wwsf','showdowns'])) version(id,state,keys)
   join public.metric_evidence m on (m.owner_id,m.revision_id,m.seat_index,m.calculation_version_id)=(p.owner_id,p.revision_id,p.hero_seat,version.id)
     and m.metric_key=any(version.keys)
   where version.state='ready' and m.eligibility='eligible' and m.exclusion_reason is null group by m.metric_key
 ) facts
 offset 0
) e on true
left join public.all_in_runs ar on (ar.owner_id,ar.revision_id,ar.engine,ar.definition)=(p.owner_id,p.revision_id,'nlhe-equity-1','all-in-nlhe-1')
left join public.all_in_awards award on (award.owner_id,award.revision_id,award.seat,award.engine,award.definition)
  =(ar.owner_id,ar.revision_id,p.hero_seat,ar.engine,ar.definition)
  and ar.status='ready' and award.net=(e.items->'net'->>'n')::numeric
$$;
revoke all on function public.poker_comparison_membership(jsonb,jsonb,boolean) from public,anon;
grant execute on function public.poker_comparison_membership(jsonb,jsonb,boolean) to authenticated;

create or replace function public.analysis_report(p_config jsonb,p_offset int default 0,p_limit int default 24,p_drill jsonb default '{}',p_rows_only boolean default false)
returns jsonb language plpgsql stable security invoker set search_path='' set jit=off set work_mem='16MB' as $$
declare
 sample_a jsonb:=p_config->'sample'; sample_b jsonb:=p_config->'compare';
 grouping text[]; chosen text[]; bucket text:=p_drill->>'bucket'; key text:=p_drill->>'metric';
 first_group text:=p_drill->>'first'; second_group text:=p_drill->>'second'; unit_filter text:=p_drill->>'unit';
 side text:=coalesce(p_drill->>'sample','a'); result jsonb; extended boolean; compact boolean; comparison_projection boolean;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if pg_column_size(p_config)>16000 or pg_column_size(p_drill)>1000
   or p_config->>'version' is distinct from '1' or sample_a->>'version' is distinct from '1'
   or not coalesce(sample_a->>'population' in ('representative','descriptive'),false)
   or not coalesce((sample_a->'filter')?'join',false)
   or jsonb_typeof(p_config->'groups') is distinct from 'array'
   or jsonb_typeof(p_config->'metrics') is distinct from 'array'
   or jsonb_array_length(p_config->'groups')>2 or jsonb_array_length(p_config->'metrics') not between 1 and (case when p_config->>'contexts'='true' then 20 else 13 end)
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
      where f#>>'{}' not in ('mode','unit','currency','source','session_id','table_size','position','pot','depth','cohort','relative','flop_players','starting','small_blind','blind_size','scope_day','latest_session','occurred_at','preflop_action','pot_size','pot_bb')),false);


 comparison_projection:=p_config->>'contexts'='true' and grouping <@ array['position']
   and chosen <@ array['hands','net','bb100','adjusted','covered_adjustment','showdown_net','nonshowdown_net',
     'vpip','pfr','rfi','cold_call','three_bet','fold_to_three_bet','blind_defense_response','cbet_flop','afq','wtsd','wsd','wwsf']
   and concat(sample_a->'filter',sample_b->'filter') !~ '"sequence"[[:space:]]*:'
   and not exists(select from jsonb_path_query(jsonb_build_array(sample_a->'filter',sample_b->'filter'),'$.**.field') f
      where f#>>'{}' not in ('scope_day','latest_session','occurred_at','mode','source','currency','unit','table_size','session_id','hero_id','batch','small_blind','blind_size'));
 comparison_projection:=coalesce(comparison_projection,false);

 if exists(select 1 from unnest(grouping) g where g is null or g not in ('month','day','source','venue','session_name','stakes','position','starting','depth','pot','texture','street','table_size','cohort','showdown','adjustment_status','coverage','relative','preflop_action','blind_response','opener_position','open_size','pot_size','spr_band','flop_pairing','flop_connected','flop_high','turn_pairing','river_pairing'))
   or exists(select 1 from unnest(chosen) m where m is null or (m not in ('hands','net','average_net','bb100','showdown_net','nonshowdown_net','adjusted','covered_adjustment','average_pot_bb','river_bet_seen','blind_defense_response') and not m=any(public.analysis_rate_keys())))
   or cardinality(chosen)<>(select count(distinct m) from unnest(chosen) m)
   or cardinality(grouping)<>(select count(distinct g) from unnest(grouping) g)
   or (bucket is not null and (bucket not in ('numerator','denominator','negative','excluded','pending') or not coalesce(key=any(chosen),false))) then
   raise exception 'Unsupported report output' using errcode='22023';
 end if;
 with membership as materialized (
   select * from public.analysis_membership(sample_a,sample_b,15000,coalesce(p_config->>'cashOnly'='true',false)) where not extended and not comparison_projection
   union all
   select * from public.ready_report_membership(sample_a,sample_b,coalesce(p_config->>'cashOnly'='true',false)) where extended and not compact and not comparison_projection
   union all
   select * from public.ready_profit_membership(sample_a) where compact and not comparison_projection
   union all
   select * from public.poker_comparison_membership(sample_a,sample_b,coalesce(p_config->>'cashOnly'='true',false)) where comparison_projection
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
   'contexts',case when p_config->>'contexts'='true' then (
     select coalesce(jsonb_agg(to_jsonb(ctx)),'[]') from (
       select sample,dim,label,count(*) count from selected
       cross join lateral (values ('game format',facts->>'mode'),('stake',concat(facts->>'unit',' ',facts->>'stakes')),
        ('table size',facts->>'table_size'),('position',facts->>'position'),('stack depth',facts->>'depth')) context(dim,label)
       group by sample,dim,label order by sample,dim,label
     ) ctx
   ) end,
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

-- Session history reports the hand ledger in the requested scope. Recorded
-- session cash flow remains in the distinct session-ledger view.
create or replace function public.poker_analytical_sessions(p_filters jsonb,p_sort text,p_offset int)
returns jsonb language sql stable security invoker set search_path='' set jit=off as $$
with population as materialized (
 select p.*,r.occurred_at,m.session_id,r.small_blind
 from public.statistics_population('core-nlhe-1',p_filters) p
 join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
 join lateral (
   select x.session_id from public.session_hand_memberships x
   where (x.owner_id,x.hand_id)=(p.owner_id,p.hand_id)
   order by x.manual_override desc,x.id limit 1
 ) m on true
), summary as materialized (
 select p.session_id,count(*) hands,count(e.net) reconciled,min(p.occurred_at) first_hand,
   count(*) filter(where p.state='pending') pending,count(*) filter(where p.state='failed') failed,
   case when count(p.small_blind)=count(*) and count(p.big_blind)=count(*) and min(p.small_blind)=max(p.small_blind) and min(p.big_blind)=max(p.big_blind)
     then min(p.small_blind)||'/'||min(p.big_blind) end stake,
   sum(e.vpip_n) vpip_n,sum(e.vpip_d) vpip_d,
   sum(e.net)::text net,sum(e.net/nullif(p.big_blind,0))::text net_bb,
   (100*sum(e.net/nullif(p.big_blind,0))/nullif(count(e.net) filter(where p.big_blind>0),0))::text bb100
 from population p
 left join lateral (
    select max(e.numerator) filter(where e.metric_key='net') net,
      sum(e.numerator) filter(where e.metric_key='vpip' and ('descriptive'=p_filters->>'sample' or e.coverage='complete_import')) vpip_n,
      sum(e.denominator) filter(where e.metric_key='vpip' and ('descriptive'=p_filters->>'sample' or e.coverage='complete_import')) vpip_d
    from public.metric_evidence e
    where p.state='ready' and e.metric_key in ('net','vpip')
    and e.eligibility='eligible' and e.exclusion_reason is null
    and (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.version_id)
    offset 0
 ) e on true
 group by p.session_id
), items as (
 select s.id,s.label,s.mode,s.namespace,s.started_at,s.ended_at,x.*,
   case when s.mode='cash' then s.currency||':'||s.minor_scale else 'chips:'||s.tournament_id end unit,
   case when s.namespace='live-logger' and s.ended_at>s.started_at then floor(extract(epoch from s.ended_at-s.started_at))::bigint end seconds
 from summary x join public.sessions s on s.id=x.session_id and s.owner_id=(select auth.uid())
), trend as (
 select id,label,unit,coalesce(started_at,first_hand) moment,hands,reconciled,
   net,
   (case when net is not null then sum(net::numeric) over w end)::text cumulative,
   vpip_n::text,vpip_d::text,
   case when vpip_d>0 then (100*sum(vpip_n) over recent_window/nullif(sum(vpip_d) over recent_window,0))::text end rolling_vpip
 from items where coalesce(started_at,first_hand) is not null and unit is not null
 window w as (partition by unit order by coalesce(started_at,first_hand),id),
        recent_window as (partition by unit order by coalesce(started_at,first_hand),id rows between 4 preceding and current row)
 order by moment desc,id desc limit 120
), page as (
 select *,row_number() over(order by
    case when p_sort='net' then unit end,
    case when p_sort='net' then net::numeric end desc nulls last,
    case when p_sort='hands' then hands end desc nulls last,
    case when p_sort='hours' then seconds end desc nulls last,
    case when p_sort='oldest' then coalesce(started_at,first_hand) end asc nulls last,
    coalesce(started_at,first_hand) desc nulls last,id) ordinal
 from items
 order by ordinal offset greatest(0,least(p_offset,10000)) limit 25
)
select jsonb_build_object(
 'count',(select count(*) from items),
 'observed',coalesce((select sum(hands) from items),0),
 'trend',coalesce((select jsonb_agg(to_jsonb(trend) order by moment,id) from trend),'[]'),
 'rows',coalesce((select jsonb_agg(to_jsonb(page) order by ordinal) from page),'[]'))
$$;
revoke all on function public.poker_analytical_sessions(jsonb,text,int) from public,anon;
grant execute on function public.poker_analytical_sessions(jsonb,text,int) to authenticated;

create or replace function public.all_in_population(p_filters jsonb)
returns table(hand_id uuid,revision_id uuid,native_id text,stamp timestamptz,day text,unit text,source text,stakes text,
  starting text,position_name text,coverage text,status text,reason text,actual text,award text,expected_micro text,
  delta_micro text,adjusted_micro text,street text,method text,engine text,definition text,equity_n text,equity_d text,
  standard_error text,sequence integer,samples integer,seed bigint,outcomes integer,fingerprint text,contenders integer)
language sql stable security invoker set search_path='' as $$
with filtered as materialized (
  select p.*,r.capacity,r.small_blind,
    h.native_hand_id,r.namespace,src.observed_metadata,
    (p.occurred_at at time zone coalesce(p_filters->>'zone','UTC'))::date::text as "day"
  from public.study_population(public.finance_bounds(
    case when p_filters->>'source'='online' then p_filters||'{"source":"import","mode":"cash"}'
    when coalesce(p_filters->>'source','')='' then (p_filters-'source')||'{"mode":"cash"}'
    else p_filters||'{"mode":"cash"}' end),array[coalesce(p_filters->>'player','hero')]) p
  join public.hands h on (h.owner_id,h.id)=(p.owner_id,p.hand_id)
  join public.hand_revisions r on (r.owner_id,r.id)=(p.owner_id,p.revision_id)
  left join public.source_records src on (src.owner_id,src.id)=(r.owner_id,r.source_record_id)
  where (p_filters->>'sample'='descriptive' or p.coverage in ('complete_import','partial_import'))
    and (nullif(p_filters->>'format','') is null or
      coalesce(src.observed_metadata->>'gameFormat','unknown')=p_filters->>'format')
    and (nullif(p_filters->>'size','') is null or r.capacity::text=p_filters->>'size')
), evidence as (
 select f.*, n.numerator net, a.net verified_net,a.award,a.expected_micro,a.delta_micro,a.adjusted_micro,
   a.equity_n,a.equity_d,a.standard_error,r.lock_street,r.method,r.engine,r.definition,r.lock_sequence,r.samples,
   r.seed,r.outcomes,r.fingerprint,r.reason,r.status run_status,
   case when r.status='ready' then (select count(*)::integer from public.all_in_awards aw
     where (aw.owner_id,aw.revision_id,aw.engine,aw.definition)=(r.owner_id,r.revision_id,r.engine,r.definition)) end contenders,
   coalesce(r.status is not null,false) or public.all_in_candidate(f.owner_id,f.revision_id) candidate
 from filtered f
 left join public.metric_evidence n on (n.owner_id,n.revision_id,n.seat_index,n.calculation_version_id)=(f.owner_id,f.revision_id,f.seat_index,f.core_id)
   and f.core_state='ready' and n.metric_key='net' and n.opportunity_key='player-hand' and n.eligibility='eligible' and n.exclusion_reason is null
 left join public.all_in_runs r on (r.owner_id,r.revision_id)=(f.owner_id,f.revision_id) and r.engine='nlhe-equity-1' and r.definition='all-in-nlhe-1'
 left join public.all_in_awards a on (a.owner_id,a.revision_id,a.engine,a.definition,a.seat)=(r.owner_id,r.revision_id,r.engine,r.definition,f.seat_index)
), qualified as (
 select e.*,case when e.run_status='ready' and verified_net is null then 'noncontender'
    when e.run_status='ready' and net is null then 'awaiting_net'
    when e.run_status='ready' and net<>verified_net then 'excluded'
    when e.run_status is not null then e.run_status
    when candidate then 'pending' else 'ordinary' end state
 from evidence e
)
select hand_id,revision_id,native_hand_id,occurred_at,day,unit,namespace,
 small_blind::text||'/'||big_blind::text,starting,position,coverage,state,
 case when state='excluded' and run_status='ready' then 'net_mismatch' else reason end,
 net::text,award::text,expected_micro::text,
 case when state='ready' then delta_micro::text end,
 case when state='ready' then adjusted_micro::text else (net*1000000)::text end,
 lock_street::text,method,engine,definition,equity_n::text,equity_d::text,standard_error::text,
 lock_sequence,samples,seed,outcomes,fingerprint,contenders
from qualified
$$;
