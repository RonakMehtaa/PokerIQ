-- Share the M9.1 membership and metric qualification paths across reports and diagnostics.
create function public.analysis_rate_keys()
returns text[] language sql immutable set search_path='' as $$
select array['vpip','pfr','rfi','open_limp','cold_call','three_bet','fold_to_three_bet','four_bet','fold_to_four_bet','squeeze','steal_attempt','sb_fold_steal','bb_fold_steal','sb_call_steal','bb_call_steal','sb_raise_steal','bb_raise_steal','cbet_flop','cbet_turn','cbet_river','delayed_cbet_turn','fold_cbet_flop','fold_cbet_turn','fold_cbet_river','call_cbet','raise_cbet','check_raise_flop','check_raise_turn','check_raise_river','donk_flop','donk_turn','donk_river','probe_turn','probe_river','double_barrel','triple_barrel','afq','wtsd','wsd','wwsf']::text[]
$$;

create function public.analysis_membership(p_a jsonb,p_b jsonb,p_cap integer,p_cash boolean default false)
returns table(hand_id uuid,revision_id uuid,facts jsonb,a boolean,b boolean)
language plpgsql stable security invoker set search_path='' set jit=off as $$
declare basic_a jsonb; basic_b jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if p_cap is null or p_cap not between 1 and 15000 or pg_column_size(p_a)>9000 or pg_column_size(p_b)>9000 then
   raise exception 'Sample query exceeds the supported bounds' using errcode='22023';
 end if;
 if p_a->>'version' is distinct from '1' or not coalesce(p_a->>'population' in ('representative','descriptive'),false)
   or not coalesce((p_a->'filter')?'join',false) then raise exception 'Invalid sample' using errcode='22023'; end if;
 perform public.analysis_validate_filter(p_a->'filter');
 basic_a:=public.analysis_prefilter(p_a->'filter');
 if p_b is not null then
   if p_b->>'version' is distinct from '1' or not coalesce(p_b->>'population' in ('representative','descriptive'),false)
     or not coalesce((p_b->'filter')?'join',false) then raise exception 'Invalid reference sample' using errcode='22023'; end if;
   perform public.analysis_validate_filter(p_b->'filter');
   basic_b:=public.analysis_prefilter(p_b->'filter');
 end if;
 return query
 select q.hand_id,q.revision_id,q.facts, public.analysis_matches(q.facts,p_a->'filter') is true,
   p_b is not null and public.analysis_matches(q.facts,p_b->'filter') is true
 from (
   select o.hand_id,o.revision_id,o.facts from public.analysis_observations o
   where (not p_cash or o.basic_facts->>'mode'='cash')
     and (basic_a is null or public.analysis_matches(o.basic_facts,basic_a) is true
       or p_b is not null and (basic_b is null or public.analysis_matches(o.basic_facts,basic_b) is true))
   limit p_cap+1
 ) q;
end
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

create or replace function public.analysis_report(p_config jsonb,p_offset int default 0,p_limit int default 24,p_drill jsonb default '{}',p_rows_only boolean default false)
returns jsonb language plpgsql stable security invoker set search_path='' set jit=off set work_mem='16MB' as $$
declare
 sample_a jsonb:=p_config->'sample'; sample_b jsonb:=p_config->'compare';
 grouping text[]; chosen text[]; bucket text:=p_drill->>'bucket'; key text:=p_drill->>'metric';
 first_group text:=p_drill->>'first'; second_group text:=p_drill->>'second'; unit_filter text:=p_drill->>'unit';
 side text:=coalesce(p_drill->>'sample','a'); result jsonb;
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
   or exists(select 1 from unnest(chosen) m where m is null or (m not in ('hands','net','average_net','bb100','showdown_net','nonshowdown_net','adjusted','covered_adjustment') and not m=any(public.analysis_rate_keys())))
   or cardinality(chosen)<>(select count(distinct m) from unnest(chosen) m)
   or cardinality(grouping)<>(select count(distinct g) from unnest(grouping) g)
   or (bucket is not null and (bucket not in ('numerator','denominator','negative','excluded','pending') or not coalesce(key=any(chosen),false))) then
   raise exception 'Unsupported report output' using errcode='22023';
 end if;
 with membership as materialized (
   select * from public.analysis_membership(sample_a,sample_b,15000,coalesce(p_config->>'cashOnly'='true',false))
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

-- Aggregate one owner-scoped scan into small cohort, month, session and coverage summaries.
create function public.study_diagnostics(p_a jsonb,p_b jsonb,p_metrics text[])
returns jsonb language plpgsql stable security invoker set search_path='' set jit=off set work_mem='16MB' as $$
declare result jsonb;
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if cardinality(p_metrics) not between 0 and 20 or p_metrics is null
   or exists(select 1 from unnest(p_metrics) k where k is null or not k=any(public.analysis_rate_keys()))
   or cardinality(p_metrics)<>(select count(distinct k) from unnest(p_metrics) k)
 then raise exception 'Unsupported diagnostics family' using errcode='22023'; end if;
 with population as materialized(select * from public.analysis_membership(p_a,p_b,6000,true)),
 scope as materialized (
   select p.*,side.sample,side.basis,facts->>'month' as month,s.id::text session,
          coalesce(s.started_at is not null and s.ended_at>s.started_at,false) finished_session
   from population p
   cross join lateral (select 'a' sample,p_a->>'population' basis where a union all
     select 'b',p_b->>'population' where b) side
   left join public.sessions s on s.owner_id=(select auth.uid()) and s.id=(facts->>'session_id')::uuid
   where (select count(*) from population)<=6000
 ), overview as (
   select sample,count(*) hands,count(*) filter(where facts->>'coverage'<>'complete_import') selective,
     count(*) filter(where facts->>'core_state'='pending') core_pending,
     count(*) filter(where facts->>'advanced_state'='pending') advanced_pending,
     count(*) filter(where facts->>'core_state'='failed') core_failed,
     count(*) filter(where facts->>'advanced_state'='failed') advanced_failed,
     count(*) filter(where facts->>'core_state'='ready') core_ready,
     count(*) filter(where facts->>'advanced_state'='ready') advanced_ready,
     count(distinct session) filter(where finished_session) sessions,
     md5(string_agg(revision_id::text,'' order by revision_id)) revision_fingerprint
   from scope group by sample
 ), metric_evidence as materialized (
   select s.sample,s.month,s.session,s.finished_session,k.key,
      (k.value->>'n')::bigint n,(k.value->>'d')::bigint d,k.value->'reasons' reasons,
      s.basis='descriptive' or s.facts->>'coverage'='complete_import' allowed
   from scope s cross join lateral jsonb_each(s.facts->'_evidence') k
   where k.key=any(p_metrics)
 ), rate_totals as (
   select sample,key,sum(n) filter(where allowed and d>0) n,sum(d) filter(where allowed and d>0) d,
     count(*) filter(where d>0 or exists(select 1 from jsonb_array_elements_text(
         case when jsonb_typeof(reasons)='array' then reasons else '[]'::jsonb end) reason)
       and not exists(select 1 from jsonb_array_elements_text(
         case when jsonb_typeof(reasons)='array' then reasons else '[]'::jsonb end) reason
         where reason ~ '(unknown|invalid|indeterminate|unsupported|incomplete|ambiguous|unreconciled|missing)')) resolved
   from metric_evidence group by sample,key
 ), reasons as (
   select sample,key,coalesce(reason,'evidence_unavailable') reason,count(*) count
   from metric_evidence cross join lateral jsonb_array_elements_text(
     case when not allowed then '["non_representative_sample"]'::jsonb
     when jsonb_typeof(reasons)='array' then reasons else '[]'::jsonb end) reason
   group by 1,2,3
 ), cluster_totals as (
   select sample,key,session id,sum(n) n,sum(d) d
   from metric_evidence where allowed and d>0 and finished_session
   group by sample,key,session
 ), cluster_rows as (
   select *,row_number() over(partition by sample,key order by d desc,id) rank from cluster_totals
 ), trends as (
   select sample,key,month,sum(n) filter(where allowed and d>0) n,sum(d) filter(where allowed and d>0) d,count(*) hands
   from metric_evidence where month is not null group by 1,2,3
 ), monthly as (
   select sample,month,count(*) recorded from scope where month is not null group by sample,month
 ), rate_rows as (
   select o.sample,k.key,jsonb_build_object('hands',o.hands,'selective',o.selective,
     'ready',coalesce(t.resolved,0),
     'pending',case when ver.advanced then o.advanced_pending else o.core_pending end,
     'failed',case when ver.advanced then o.advanced_failed else o.core_failed end,
     'n',coalesce(t.n,0),'d',coalesce(t.d,0),'clusterCount',(select count(*) from cluster_rows c where c.sample=o.sample and c.key=k.key),
     'clusters',coalesce((select jsonb_agg(jsonb_build_object('id',id,'n',n,'d',d) order by rank)
           from cluster_rows c where c.sample=o.sample and c.key=k.key and rank<=200),'[]'),
     'reasons',coalesce((select jsonb_object_agg(reason,count) from reasons r where r.sample=o.sample and r.key=k.key),'{}'),
     'trend',coalesce((select jsonb_agg(to_jsonb(x)-array['sample','key'] order by month)
           from (select s.*,m.recorded from trends s join monthly m using(sample,month) where s.sample=o.sample and s.key=k.key order by month desc limit 24) x),'[]')
   ) value
   from overview o cross join unnest(p_metrics) k(key)
   cross join lateral (select k.key not in ('vpip','pfr','three_bet','fold_to_three_bet','four_bet','afq') advanced) ver
   left join rate_totals t on t.sample=o.sample and t.key=k.key
 ), composition as (
   select s.sample,k.dim,coalesce(s.facts->>k.dim,'Unknown') label,count(*) n
   from scope s cross join unnest(array['source','coverage','stakes','table_size','format','position','depth','cohort','pot']) k(dim)
   group by 1,2,3
 ), context as (
   select sample,dim,jsonb_object_agg(label,n) labels from composition group by 1,2
 ), financial as (
   select s.sample,s.facts->>'unit' unit,count(*) hands,count(*) filter(where s.facts->>'net' is not null) reconciled,
      sum((s.facts->>'net')::numeric)::text actual,sum((s.facts->>'adjusted')::numeric)::text adjusted,
      sum((s.facts->>'net')::numeric) filter(where s.facts->>'showdown'='showdown')::text showdown,
      sum((s.facts->>'net')::numeric) filter(where s.facts->>'showdown'='no-showdown')::text nonshowdown,
      sum((s.facts->>'adjustment')::numeric)::text adjustment,
      count(*) filter(where s.facts->>'all_in_eligible'='yes') eligible,
      count(*) filter(where s.facts->>'adjustment_status'='ready') covered,
      count(*) filter(where s.facts->>'adjustment_status'='excluded') excluded,
      count(*) filter(where s.facts->>'adjustment_status' in ('pending','awaiting_net','failed')) pending,
      count(*) filter(where s.facts->>'adjustment_status'='ready' and r.method='exact') exact,
      count(*) filter(where s.facts->>'adjustment_status'='ready' and r.method='simulation') simulated
   from scope s left join public.all_in_runs r on r.owner_id=(select auth.uid()) and r.revision_id=s.revision_id
         and r.engine='nlhe-equity-1' and r.definition='all-in-nlhe-1'
   group by 1,2
 ), quality as (
   select sample,
     count(*) filter(where facts->>'hole' is null) missing_cards,
     count(*) filter(where facts->>'position' is null) unknown_position,
     count(*) filter(where nullif(facts->'_actions','null') is null) uncertain_actions,
     count(*) filter(where facts->>'net' is null) unreconciled,
     count(*) filter(where facts->>'coverage' in ('complete_manual','partial_live_note','invalid')) unknown_sampling,
     count(*) filter(where facts->>'core_state'='pending' or facts->>'advanced_state'='pending') pending_evidence,
     count(*) filter(where facts->>'adjustment_status'='excluded') unsupported_adjustment
   from scope group by sample
 )
 select jsonb_build_object('over_limit',(select count(*)>6000 from population),
  'generated_at',statement_timestamp(),'overlap',(select count(*) from population where a and b),
  'samples',coalesce((select jsonb_object_agg(sample,to_jsonb(o)-'sample') from overview o),'{}'),
  'rates',coalesce((select jsonb_agg(to_jsonb(rate_rows) order by sample,key) from rate_rows),'[]'),
  'contexts',coalesce((select jsonb_agg(to_jsonb(context) order by sample,dim) from context),'[]'),
  'financial',coalesce((select jsonb_agg(to_jsonb(financial) order by sample,unit) from financial),'[]'),
  'quality',coalesce((select jsonb_object_agg(sample,to_jsonb(q)-'sample') from quality q),'{}'),
  'library_quality',case when cardinality(p_metrics)=0 then jsonb_build_object(
    'missing_duration',(select count(*) from public.sessions s where s.owner_id=(select auth.uid()) and s.mode='cash'
       and s.ended_at is not null and (s.started_at is null or s.started_at>=s.ended_at)),
    'duplicate_imports',(select count(*) from public.source_records s where s.owner_id=(select auth.uid()) and s.status='duplicate'),
    'conflicting_imports',(select count(*) from public.source_records s where s.owner_id=(select auth.uid()) and s.status='conflict'),
    'incomplete_hands',(select count(*) from public.statistics_active_hands s join public.hand_revisions r on
       (r.owner_id,r.id)=(s.owner_id,s.revision_id) where s.owner_id=(select auth.uid()) and s.mode='cash' and r.status<>'complete'),
    'superseded_evidence',(select count(distinct m.revision_id) from public.metric_revision_runs m
       join public.hand_revisions r on (r.owner_id,r.id)=(m.owner_id,m.revision_id)
       join public.hands h on (h.owner_id,h.id)=(r.owner_id,r.hand_id)
       where m.owner_id=(select auth.uid()) and h.active_revision_id<>r.id)
  ) end) into result;
 if result->>'over_limit'='true' then raise exception 'Narrow the historical samples to at most 6,000 candidate cash hands' using errcode='54000'; end if;
 return result;
end
$$;

revoke all on function public.analysis_rate_keys(),public.analysis_membership(jsonb,jsonb,integer,boolean),
 public.study_diagnostics(jsonb,jsonb,text[]) from public,anon,authenticated;
grant execute on function public.analysis_rate_keys(),public.analysis_membership(jsonb,jsonb,integer,boolean),
 public.study_diagnostics(jsonb,jsonb,text[]) to authenticated;

create table public.study_collections (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 90),
 category text not null default '' check(length(category)<=60),
 notes text not null default '' check(length(notes)<=4000),
 created_at timestamptz not null default now(),
 unique(owner_id,id),
 unique(owner_id,name)
);
create table public.study_diagnostic_reviews (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 metric text not null check(length(metric) between 1 and 70),
 definition_version text not null check(length(definition_version) between 1 and 70),
 configuration jsonb not null check(jsonb_typeof(configuration)='object' and pg_column_size(configuration)<=10000),
 config_key text generated always as (md5(configuration::text)) stored,
 basis_fingerprint text check(basis_fingerprint ~ '^[a-f0-9]{32}$'),
 collection_id uuid,
 status text not null default 'open' check(status in ('open','reviewed','dismissed')),
 notes text not null default '' check(length(notes)<=4000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner_id,metric,definition_version,config_key),
 foreign key(owner_id,collection_id) references public.study_collections(owner_id,id) on delete set null(collection_id)
);
create table public.study_collection_hands (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 collection_id uuid not null,
 hand_id uuid not null,
 created_at timestamptz not null default now(),
 unique(owner_id,collection_id,hand_id),
 foreign key(owner_id,collection_id) references public.study_collections(owner_id,id) on delete cascade,
 foreign key(owner_id,hand_id) references public.hands(owner_id,id) on delete cascade
);
create index study_collections_by_hand on public.study_collection_hands(owner_id,hand_id);
create index study_reviews_recent on public.study_diagnostic_reviews(owner_id,updated_at desc);
do $$
declare r text;
begin
 foreach r in array array['study_collections','study_diagnostic_reviews','study_collection_hands'] loop
   execute format('alter table public.%I enable row level security',r);
   execute format('revoke all on public.%I from public,anon,authenticated',r);
   execute format('grant select,delete on public.%I to authenticated',r);
   execute format('create policy study_owner on public.%I to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()))',r);
 end loop;
end
$$;
grant insert(name,category,notes),update(name,category,notes) on public.study_collections to authenticated;
grant insert(metric,definition_version,configuration,basis_fingerprint),update(status,notes,collection_id,updated_at) on public.study_diagnostic_reviews to authenticated;
grant insert(collection_id,hand_id) on public.study_collection_hands to authenticated;

create function public.study_save_diagnostic(p_metric text,p_config jsonb,p_fingerprint text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare found_id uuid; mode text:=p_config->>'category';
begin
 if auth.uid() is null then raise insufficient_privilege; end if;
 if pg_column_size(p_config)>10000 or p_config->>'version' is distinct from '1' or
   not coalesce(p_metric=any(public.analysis_rate_keys()) or
     p_metric in ('net','showdown_net','nonshowdown_net','adjusted','covered_adjustment','hands')
       and mode in ('financial','variance','quality'),false) then
   raise exception 'Invalid diagnostic configuration' using errcode='22023';
 end if;
 perform public.analysis_validate_filter(p_config->'a'->'filter');
 if p_config?'b' then perform public.analysis_validate_filter(p_config->'b'->'filter'); end if;
 insert into public.study_diagnostic_reviews(metric,definition_version,configuration,basis_fingerprint)
 values(p_metric,'session-comparison-1',p_config,p_fingerprint)
 on conflict(owner_id,metric,definition_version,config_key) do nothing returning id into found_id;
 if found_id is null then
    select id into found_id from public.study_diagnostic_reviews where owner_id=(select auth.uid()) and
      metric=p_metric and definition_version='session-comparison-1' and config_key=md5(p_config::text);
 end if;
 return found_id;
end
$$;
revoke all on function public.study_save_diagnostic(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.study_save_diagnostic(text,jsonb,text) to authenticated;

alter function poker_private.archive_spec(text) rename to archive_spec_before_diagnostics;
create function poker_private.archive_spec(p_table text)
returns jsonb language sql immutable set search_path='' as $$
select case p_table
 when 'study_collections' then '{"columns":["id","name","category","notes","created_at"],"money":[],"references":{},"keys":["name"]}'::jsonb
 when 'study_diagnostic_reviews' then '{"columns":["id","metric","definition_version","configuration","basis_fingerprint","collection_id","status","notes","created_at","updated_at"],"money":[],"references":{"collection_id":"study_collections"},"keys":["metric","definition_version","configuration"]}'::jsonb
 when 'study_collection_hands' then '{"columns":["id","collection_id","hand_id","created_at"],"money":[],"references":{"collection_id":"study_collections","hand_id":"hands"},"keys":["collection_id","hand_id"]}'::jsonb
 else poker_private.archive_spec_before_diagnostics(p_table) end
$$;
alter function public.archive_snapshot(boolean) rename to archive_snapshot_before_diagnostics;
revoke all on function public.archive_snapshot_before_diagnostics(boolean) from public,anon,authenticated;
create function public.archive_snapshot(p_originals boolean default true)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare u uuid:=auth.uid(); result jsonb; t text; rows jsonb; count_so_far bigint;
begin
 if u is null then raise insufficient_privilege; end if;
 result:=public.archive_snapshot_before_diagnostics(p_originals);
 select sum(jsonb_array_length(value)) into count_so_far from jsonb_each(result);
 foreach t in array array['study_collections','study_diagnostic_reviews','study_collection_hands'] loop
   execute format('select coalesce(jsonb_agg(poker_private.archive_projection($2,to_jsonb(s)) order by s.id),''[]'')
     from (select * from public.%I where owner_id=$1 limit 250001) s',t) into rows using u,t;
   count_so_far:=count_so_far+jsonb_array_length(rows);
   if count_so_far>250000 then raise exception 'Archive record limit exceeded' using errcode='54000'; end if;
   result:=result||jsonb_build_object(t,rows);
   if pg_column_size(result)>100663296 then raise exception 'Archive data exceeds the unpacked limit' using errcode='54000'; end if;
 end loop;
 return result;
end
$$;
revoke all on function public.archive_snapshot(boolean) from public,anon,authenticated;
grant execute on function public.archive_snapshot(boolean) to authenticated;

alter function poker_private.archive_store(uuid,text,jsonb) rename to archive_store_before_diagnostics;
create function poker_private.archive_store(p_job uuid,p_kind text,p_row jsonb)
returns text language plpgsql set search_path='' as $$
declare side text; f jsonb;
begin
 if p_kind='study_diagnostic_reviews' and p_row->'configuration'->>'version'='1' then
   foreach side in array array['a','b'] loop
     f:=p_row #> array['configuration',side,'filter'];
     if f is not null then
       begin
         perform public.analysis_validate_filter(f);
       exception when invalid_parameter_value then continue;
       end;
       p_row:=jsonb_set(p_row,array['configuration',side,'filter'],poker_private.analysis_archive_filter(p_job,f));
     end if;
   end loop;
 end if;
 return poker_private.archive_store_before_diagnostics(p_job,p_kind,p_row);
end
$$;
revoke all on function poker_private.archive_store(uuid,text,jsonb),poker_private.archive_spec(text) from public,anon,authenticated;
