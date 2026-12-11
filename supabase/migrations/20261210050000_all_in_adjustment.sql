-- Signed server derivations are separate from browser-writeable core evidence.
create extension if not exists pgcrypto with schema extensions;
create table poker_private.adjustment_signer (
  singleton boolean primary key default true check(singleton),
  secret text not null check(secret ~ '^[0-9a-f]{64}$')
);
revoke all on poker_private.adjustment_signer from public,anon,authenticated;

create table public.all_in_runs (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  engine text not null,
  definition text not null,
  status text not null check(status in ('ready','excluded','failed')),
  reason text,
  fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
  method text check(method in ('exact','simulation')),
  lock_street public.poker_street,
  lock_sequence integer,
  pot_index integer,
  distributable bigint,
  outcomes integer,
  samples integer,
  seed bigint,
  updated_at timestamptz not null default now(),
  primary key(owner_id,revision_id,engine,definition),
  foreign key(owner_id,revision_id) references public.hand_revisions(owner_id,id) on delete cascade,
  foreign key(owner_id,revision_id,lock_sequence) references public.hand_events(owner_id,revision_id,sequence) on delete cascade,
  check (
    (status='ready' and reason is null and method is not null and lock_street in ('preflop','flop','turn') and lock_sequence is not null
      and pot_index>=0 and distributable>0 and outcomes>0 and
      ((method='exact' and seed is null and samples is null) or (method='simulation' and seed between 0 and 4294967295 and samples=outcomes)))
    or (status<>'ready' and reason is not null and method is null)
  )
);

create table public.all_in_awards (
  owner_id uuid not null,
  revision_id uuid not null,
  engine text not null,
  definition text not null,
  seat smallint not null,
  player_id uuid not null,
  net bigint not null,
  award bigint not null check(award>=0),
  expected_micro numeric(32,0) not null check(expected_micro>=0),
  delta_micro numeric(32,0) generated always as (expected_micro - award::numeric*1000000) stored,
  adjusted_micro numeric(32,0) generated always as (expected_micro + (net::numeric-award::numeric)*1000000) stored,
  equity_n numeric(30,0) not null check(equity_n>=0),
  equity_d numeric(30,0) not null check(equity_d>0 and equity_n<=equity_d),
  standard_error numeric check(standard_error between 0 and 0.002),
  primary key(owner_id,revision_id,engine,definition,seat),
  foreign key(owner_id,revision_id,engine,definition) references public.all_in_runs(owner_id,revision_id,engine,definition) on delete cascade,
  foreign key(owner_id,revision_id,seat,player_id) references public.hand_seats(owner_id,revision_id,seat_index,player_id) on delete cascade
);
alter table public.all_in_runs enable row level security;
alter table public.all_in_awards enable row level security;
revoke all on public.all_in_runs,public.all_in_awards from public,anon,authenticated;
grant select on public.all_in_runs,public.all_in_awards to authenticated;
create policy all_in_owner on public.all_in_runs for select to authenticated using (owner_id=(select auth.uid()));
create policy all_in_owner on public.all_in_awards for select to authenticated using (owner_id=(select auth.uid()));

create function public.persist_all_in_adjustment(p_payload text,p_signature text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid(); secret_key text; signature text; j jsonb; rev uuid; status_value text;
  eng text; def text; award_row jsonb; count_rows int; rows_written int;
begin
  if u is null or p_payload is null or octet_length(p_payload)>24000 or p_signature !~ '^[0-9a-f]{64}$' then raise insufficient_privilege; end if;
  select secret into secret_key from poker_private.adjustment_signer;
  if secret_key is null then raise insufficient_privilege; end if;
  signature:=encode(extensions.hmac(convert_to(p_payload,'UTF8'),decode(secret_key,'hex'),'sha256'),'hex');
  -- Compare digests of both signatures to avoid a contiguous-prefix comparison.
  if sha256(convert_to(signature,'UTF8')) is distinct from sha256(convert_to(p_signature,'UTF8')) then raise insufficient_privilege; end if;
  j:=p_payload::jsonb;
  if j->>'owner' is distinct from u::text then raise insufficient_privilege; end if;
  rev:=(j->>'revision')::uuid; eng:=j->>'engine'; def:=j->>'definition'; status_value:=j->>'status';
  if eng is distinct from 'nlhe-equity-1' or def is distinct from 'all-in-nlhe-1' then raise check_violation; end if;
  if not exists(select 1 from public.statistics_active_hands a where a.owner_id=u and a.revision_id=rev and a.mode='cash') then return false; end if;
  insert into public.all_in_runs(owner_id,revision_id,engine,definition,status,reason,fingerprint,method,lock_street,lock_sequence,pot_index,distributable,outcomes,samples,seed)
  values(u,rev,eng,def,status_value,j->>'reason',j->>'fingerprint',j->>'method',(j->>'street')::public.poker_street,
    (j->>'sequence')::integer,(j->>'pot')::integer,(j->>'distributable')::bigint,(j->>'outcomes')::integer,
    (j->>'samples')::integer,(j->>'seed')::bigint)
  on conflict(owner_id,revision_id,engine,definition) do update
    set status=excluded.status,reason=excluded.reason,fingerprint=excluded.fingerprint,method=excluded.method,
    lock_street=excluded.lock_street,lock_sequence=excluded.lock_sequence,pot_index=excluded.pot_index,
    distributable=excluded.distributable,outcomes=excluded.outcomes,samples=excluded.samples,seed=excluded.seed,updated_at=now()
    where public.all_in_runs.status='failed';
  get diagnostics rows_written=row_count;
  if rows_written=0 then return false; end if;
  count_rows:=coalesce(jsonb_array_length(j->'players'),0);
  if status_value='ready' then
    if count_rows not between 2 and 10 then raise check_violation; end if;
    for award_row in select value from jsonb_array_elements(j->'players') loop
      insert into public.all_in_awards(owner_id,revision_id,engine,definition,seat,player_id,net,award,expected_micro,equity_n,equity_d,standard_error)
      values(u,rev,eng,def,(award_row->>'seat')::smallint,(award_row->>'player')::uuid,(award_row->>'net')::bigint,
       (award_row->>'award')::bigint,(award_row->>'expectedMicro')::numeric,(award_row#>>'{equity,numerator}')::numeric,
       (award_row#>>'{equity,denominator}')::numeric,(award_row->>'error')::numeric);
    end loop;
    if not exists(select 1 from public.all_in_awards where owner_id=u and revision_id=rev and engine=eng and definition=def
      group by revision_id having sum(expected_micro)=(j->>'distributable')::numeric*1000000 and sum(award)=(j->>'distributable')::numeric)
      then raise check_violation; end if;
  elsif count_rows<>0 then raise check_violation;
  end if;
  return true;
end $$;
revoke all on function public.persist_all_in_adjustment(text,text) from public,anon,authenticated;
grant execute on function public.persist_all_in_adjustment(text,text) to authenticated;

create function public.all_in_candidate(p_owner uuid,p_revision uuid)
returns boolean language sql stable security invoker set search_path='' as $$
select exists (select 1 from public.hand_events e
  where (e.owner_id,e.revision_id)=(p_owner,p_revision) and (e.kind='all_in' or e.all_in))
or exists(select 1 from public.hand_seats s join public.hand_events e
  on (e.owner_id,e.revision_id,e.seat_index)=(s.owner_id,s.revision_id,s.seat_index)
  where (s.owner_id,s.revision_id)=(p_owner,p_revision) and s.dealt_in is distinct from false and s.starting_stack>0
  group by s.seat_index,s.starting_stack having sum(e.contributed)>=s.starting_stack)
$$;

create function public.all_in_queue(p_limit integer,p_retry boolean)
returns table(hand_id uuid,revision_id uuid,coverage text,observed_metadata jsonb,observation jsonb)
language sql stable security invoker set search_path='' as $$
select a.hand_id,a.revision_id,a.coverage,a.observed_metadata,a.observation
from public.statistics_active_hands a
left join public.all_in_runs r on (r.owner_id,r.revision_id)=(a.owner_id,a.revision_id) and r.engine='nlhe-equity-1' and r.definition='all-in-nlhe-1'
where a.owner_id=(select auth.uid()) and a.mode='cash'
  and case when p_retry then r.status='failed' else r.status is null end
  and public.all_in_candidate(a.owner_id,a.revision_id)
order by a.occurred_at desc nulls last,a.hand_id limit greatest(1,least(8,p_limit))
$$;
revoke all on function public.all_in_candidate(uuid,uuid),public.all_in_queue(integer,boolean) from public,anon,authenticated;
grant execute on function public.all_in_candidate(uuid,uuid),public.all_in_queue(integer,boolean) to authenticated;

create function public.all_in_population(p_filters jsonb)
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
    else p_filters||'{"mode":"cash"}' end),array['hero']) p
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

create function public.all_in_report(p_filters jsonb,p_group text)
returns jsonb language sql stable security invoker set search_path='' as $$
with cohort as materialized(select * from public.all_in_population(p_filters)),
units as (select distinct unit from cohort where unit is not null order by unit),
picked as (select coalesce(nullif(p_filters->>'unit',''),(select unit from units limit 1)) unit),
chosen as materialized(select * from cohort where unit=(select unit from picked)),
totals as (
 select count(*) filter(where status<>'ordinary') candidate,
  count(*) filter(where method is not null and reason is null and status<>'noncontender') eligible,
  count(*) filter(where status='ready') adjusted,
  count(*) filter(where status='excluded') excluded,
  count(*) filter(where status in ('pending','awaiting_net')) pending,
  count(*) filter(where status='failed') failed,
  count(*) filter(where status='noncontender') noncontender,
  count(*) filter(where status='ordinary') ordinary,
  count(*) filter(where method='exact' and status='ready') exact,
  count(*) filter(where method='simulation' and status='ready') simulation,
  count(actual) reconciled,sum(actual::numeric)::text actual,sum(award::numeric) filter(where status='ready')::text awards,
  sum(expected_micro::numeric) filter(where status='ready')::text expected,
  sum(delta_micro::numeric)::text delta,sum(adjusted_micro::numeric)::text adjusted_net
 from chosen
), buckets as (
 select coalesce(case p_group when 'street' then street when 'stakes' then stakes when 'date' then left(day,7)
    when 'source' then source when 'starting' then starting when 'position' then position_name
    when 'players' then case when contenders=2 then 'Heads-up' when contenders>2 then 'Multiway' end end,'Unknown') label,
  count(actual) reconciled,count(*) filter(where status='ready') adjusted,
  count(*) filter(where status='excluded') excluded,count(*) filter(where status in ('pending','awaiting_net')) pending,
  sum(actual::numeric)::text actual,sum(delta_micro::numeric)::text delta,sum(adjusted_micro::numeric)::text adjusted_net
 from chosen group by 1 order by 1 limit 120
), days as (
 select coalesce(day,'Undated') as "day",min(stamp) stamp,count(*) count,sum(actual::numeric)*1000000 actual,
   sum(adjusted_micro::numeric) adjusted,sum(coalesce(delta_micro::numeric,0)) delta
 from chosen where actual is not null group by 1
), series as (
 select k.key,public.finance_curve(coalesce(jsonb_agg(jsonb_build_object('day',d.day,'ref',null,'count',d.count,'increment',
    case k.key when 'actual' then d.actual when 'adjusted' then d.adjusted else d.delta end) order by d.day='Undated',d.day)
    filter(where d.day is not null),'[]')) series
 from (values('actual'),('adjusted'),('delta')) k(key) left join days d on true group by k.key
), reasons as (
 select reason,count(*) count from chosen where reason is not null group by reason order by count desc,reason
)
select jsonb_build_object('unit',(select unit from picked),'units',coalesce((select jsonb_agg(unit) from units),'[]'),
 'totals',(select to_jsonb(totals) from totals),'groups',coalesce((select jsonb_agg(to_jsonb(buckets)) from buckets),'[]'),
 'reasons',coalesce((select jsonb_agg(to_jsonb(reasons)) from reasons),'[]'),
 'series',(select jsonb_object_agg(key,series) from series))
$$;

create function public.all_in_report_rows(p_filters jsonb,p_offset integer,p_limit integer)
returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(to_jsonb(c) order by c.stamp desc nulls last,c.hand_id),'[]')
from (
 select * from public.all_in_population(p_filters)
 where (nullif(p_filters->>'unit','') is null or unit=p_filters->>'unit')
   and (nullif(p_filters->>'state','') is null or status=p_filters->>'state')
   and (nullif(p_filters->>'day','') is null or (p_filters->>'day'='Undated' and day is null) or day=p_filters->>'day')
 order by stamp desc nulls last,hand_id
 offset greatest(0,least(100000,p_offset)) limit greatest(1,least(10001,p_limit))
) c
$$;
revoke all on function public.all_in_population(jsonb),public.all_in_report(jsonb,text),public.all_in_report_rows(jsonb,integer,integer) from public,anon,authenticated;
grant execute on function public.all_in_population(jsonb),public.all_in_report(jsonb,text),public.all_in_report_rows(jsonb,integer,integer) to authenticated;
