alter table public.metric_evidence
  add column numerator numeric(40,0) not null default 0,
  add column denominator bigint not null default 0 check (denominator>=0),
  add column opportunities bigint not null default 0 check (opportunities>=0),
  add column supporting_sequences integer[] not null default '{}' check(cardinality(supporting_sequences)<=1024),
  add column coverage text not null default 'invalid',
  add column evidence_position text;
grant insert(numerator,denominator,opportunities,supporting_sequences,coverage,evidence_position)
  on public.metric_evidence to authenticated;

create table public.metric_revision_runs (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  calculation_version_id uuid not null,
  status text not null check(status in ('ready','failed')),
  issue text,
  finished_at timestamptz not null default now(),
  unique(owner_id,revision_id,calculation_version_id),
  foreign key(owner_id,revision_id) references public.hand_revisions(owner_id,id) on delete cascade,
  foreign key(owner_id,calculation_version_id) references public.calculation_versions(owner_id,id) on delete cascade
);
alter table public.metric_revision_runs enable row level security;
revoke all on public.metric_revision_runs from public,anon,authenticated;
grant select on public.metric_revision_runs to authenticated;
grant insert(revision_id,calculation_version_id,status,issue),update(status,issue,finished_at)
  on public.metric_revision_runs to authenticated;
create policy metric_runs_owner on public.metric_revision_runs to authenticated
  using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));

create view public.statistics_active_hands with(security_invoker=true) as
select h.owner_id,h.id hand_id,h.namespace,h.mode,r.id revision_id,r.hero_seat,r.occurred_at,r.capacity,
  r.currency,r.minor_scale,r.tournament_id,r.small_blind,r.big_blind,r.source_record_id,
  src.observed_metadata,coalesce(current_live.observation,live.observation) observation,
  case when live.coverage is not null then live.coverage
       when h.namespace='live-logger' then 'partial_live_note'
       when r.status='complete' and r.origin='import' then 'complete_import'
       when r.status='complete' then 'complete_manual'
       when r.origin='import' then 'partial_import' else 'partial_manual' end coverage,
  case when h.namespace='live-logger' then 'live'
       when r.origin='import' or exists(select 1 from public.hand_revisions prior
         where (prior.owner_id,prior.hand_id)=(h.owner_id,h.id) and prior.origin='import') then 'import'
       else 'manual' end source_kind,
  membership.session_id
from public.hands h
join public.hand_revisions r on (r.owner_id,r.id)=(h.owner_id,h.active_revision_id)
left join lateral(select session_id from public.session_hand_memberships m
  where (m.owner_id,m.hand_id)=(h.owner_id,h.id) order by manual_override desc,id limit 1) membership on true
left join lateral(select coverage,observation from public.live_hand_observations o
  where (o.owner_id,o.hand_id)=(h.owner_id,h.id) order by created_at,id limit 1) live on true
left join lateral(select observation from public.live_hand_observations o
  where (o.owner_id,o.hand_id)=(h.owner_id,h.id)
  order by (o.revision_id=r.id) desc,o.created_at desc,o.id desc limit 1) current_live on true
left join public.source_records src on (src.owner_id,src.id)=(r.owner_id,r.source_record_id)
where not exists(select 1 from public.live_hand_observations o join public.sessions s
  on (s.owner_id,s.id)=(o.owner_id,o.session_id) where (o.owner_id,o.hand_id)=(h.owner_id,h.id) and s.ended_at is null)
and not exists(select 1 from public.sessions s where (s.owner_id,s.id)=(h.owner_id,membership.session_id)
  and s.namespace='live-logger' and s.ended_at is null);
revoke all on public.statistics_active_hands from public,anon,authenticated;
grant select on public.statistics_active_hands to authenticated;

create function public.persist_core_statistics(p_revision uuid,p_version text,p_rows jsonb,p_issue text default null)
returns void language plpgsql security invoker set search_path='' as $$
declare u uuid:=auth.uid(); v uuid; prior text;
begin
  if u is null or not exists(select 1 from public.hand_revisions
    where owner_id=u and id=p_revision and sealed) then raise insufficient_privilege; end if;
  if length(p_version) not between 1 and 50 or jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_array_length(p_rows)>400 or octet_length(p_rows::text)>1048576 or length(p_issue)>60
    then raise exception 'Invalid metric evidence batch' using errcode='22023'; end if;
  insert into public.calculation_versions(calculation_key,version,metadata)
    values('core_statistics',p_version,'{"kind":"core_hand_metrics"}')
    on conflict(owner_id,calculation_key,version) do nothing;
  select id into strict v from public.calculation_versions where owner_id=u and calculation_key='core_statistics' and version=p_version;
  perform pg_advisory_xact_lock(hashtextextended(u::text||'/statistics/'||p_revision||'/'||v,0));
  select status into prior from public.metric_revision_runs where owner_id=u and revision_id=p_revision and calculation_version_id=v;
  if prior='ready' then return; end if;
  if p_issue is null then
    insert into public.metric_evidence(revision_id,seat_index,player_id,calculation_version_id,metric_key,opportunity_key,
      event_sequence,eligibility,outcome,exclusion_reason,numerator,denominator,opportunities,supporting_sequences,coverage,evidence_position)
    select p_revision,e.seat,e.player,v,e.metric,'player-hand',e.sequences[1],
      case when e.qualified then 'eligible' else 'ineligible' end,null,e.reason,e.numerator,e.denominator,e.opportunities,
      e.sequences,e.coverage,e.position
    from jsonb_to_recordset(p_rows) as e(seat smallint,player uuid,metric text,qualified boolean,reason text,
      numerator numeric(40,0),denominator bigint,opportunities bigint,sequences integer[],coverage text,position text);
  end if;
  insert into public.metric_revision_runs(revision_id,calculation_version_id,status,issue)
    values(p_revision,v,case when p_issue is null then 'ready' else 'failed' end,p_issue)
    on conflict(owner_id,revision_id,calculation_version_id) do update
      set status=excluded.status,issue=excluded.issue,finished_at=now();
end;
$$;

create function public.statistics_pending(p_version text,p_limit integer default 8)
returns table(hand_id uuid,revision_id uuid,coverage text,source_record_id uuid,observed_metadata jsonb,observation jsonb)
language sql stable security invoker set search_path='' as $$
select a.hand_id,a.revision_id,a.coverage,a.source_record_id,a.observed_metadata,a.observation
from public.statistics_active_hands a
left join public.calculation_versions v on v.owner_id=a.owner_id and v.calculation_key='core_statistics' and v.version=p_version
left join public.metric_revision_runs r on (r.owner_id,r.revision_id,r.calculation_version_id)=(a.owner_id,a.revision_id,v.id)
where a.owner_id=(select auth.uid()) and r.status is distinct from 'ready'
order by (r.status is not null),r.finished_at nulls first,a.occurred_at desc nulls last,a.hand_id
limit greatest(1,least(p_limit,12))
$$;

create function public.statistics_population(p_version text,p_filters jsonb)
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
  and case coalesce(p_filters->>'player','hero')
    when 'hero' then s.seat_index=a.hero_seat
    when 'all' then true else s.player_id::text=p_filters->>'player' end
  and (p_filters->>'mode' is null or a.mode::text=p_filters->>'mode')
  and (p_filters->>'source' is null or a.source_kind=p_filters->>'source')
  and (p_filters->>'currency' is null or a.currency=p_filters->>'currency')
  and (p_filters->>'small' is null or a.small_blind::text=p_filters->>'small')
  and (p_filters->>'big' is null or a.big_blind::text=p_filters->>'big')
  and (p_filters->>'from' is null or a.occurred_at>=(p_filters->>'from')::timestamptz)
  and (p_filters->>'through' is null or a.occurred_at<(p_filters->>'through')::timestamptz)
  and (p_filters->>'session' is null or a.session_id::text=p_filters->>'session')
  and (p_filters->>'coverage' is null or a.coverage=p_filters->>'coverage')
  and (p_filters->>'capacity' is null or a.capacity::text=p_filters->>'capacity')
  and (p_filters->>'position' is null or coalesce((
    select evidence_position from public.metric_evidence e
    where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(a.owner_id,a.revision_id,s.seat_index,v.id)
      and e.metric_key='hands'
  ),s.position,'unknown')=p_filters->>'position')
order by a.hand_id,s.player_id,(s.seat_index=a.hero_seat) desc nulls last,s.seat_index
$$;

create function public.statistics_totals(p_version text,p_filters jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
with population as materialized(select * from public.statistics_population(p_version,p_filters)),
config as (select p_filters->>'sample'='descriptive' as descriptive),
scope as (
  select p.*,e.metric_key,e.opportunities,e.numerator,e.denominator,e.eligibility,
    coalesce(e.coverage,p.coverage) evidence_coverage,
    case when not coalesce(config.descriptive,false) and coalesce(e.coverage,p.coverage) not in ('complete_import','partial_import')
      and e.metric_key not in ('net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net')
      and coalesce(e.coverage,p.coverage)<>'invalid' then 'non_representative_sample' else e.exclusion_reason end reason,
    case when e.metric_key in ('net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net') then
      case when p.currency is not null then p.currency||':'||p.minor_scale else 'chips:'||p.tournament_id end
    end unit
  from population p cross join config join public.metric_evidence e on
    (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.version_id)
  where p.state='ready'
),
tallies as (
 select metric_key metric,unit,reason,evidence_coverage coverage,case when metric_key='bb100' then big_blind::text end blind,
   count(*)::text selected,
   (count(*) filter(where eligibility='eligible' and reason is null))::text qualified,
   coalesce(sum(numerator) filter(where eligibility='eligible' and reason is null),0)::text n,
   coalesce(sum(denominator) filter(where eligibility='eligible' and reason is null),0)::text d,
   coalesce(sum(opportunities) filter(where eligibility='eligible' and reason is null),0)::text opp
 from scope group by 1,2,3,4,5
), units as (
 select case when currency is not null then currency||':'||minor_scale else 'chips:'||tournament_id end unit,
 count(*)::text selected,(count(*) filter(where state='pending'))::text pending,
 (count(*) filter(where state='failed'))::text failed
 from population group by 1
), samples as (select coverage,count(*)::text count from population group by coverage)
select jsonb_build_object('recorded',(select count(distinct hand_id)::text from population),
  'selected',(select count(*)::text from population),
  'pending',(select count(*)::text from population where state='pending'),
  'failed',(select count(*)::text from population where state='failed'),
  'coverage',coalesce((select jsonb_agg(to_jsonb(samples)) from samples),'[]'),
  'units',coalesce((select jsonb_agg(to_jsonb(units)) from units),'[]'),
  'tallies',coalesce((select jsonb_agg(to_jsonb(tallies)) from tallies),'[]'))
$$;

create function public.statistics_drill(p_version text,p_filters jsonb,p_metric text,p_bucket text,p_offset integer default 0)
returns table(hand_id uuid,seat_index smallint,revision_id uuid,outcome text,supporting_sequences integer[],numerator text,denominator text)
language sql stable security invoker set search_path='' as $$
with evidence as (
  select p.hand_id,p.seat_index,p.revision_id,e.supporting_sequences,e.numerator::text,e.denominator::text,
    case when e.coverage not in ('complete_import','partial_import','invalid') and
       p_filters->>'sample' is distinct from 'descriptive' and
       e.metric_key not in ('net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net')
       then 'non_representative_sample' else e.exclusion_reason end outcome
  from public.statistics_population(p_version,p_filters) p join public.metric_evidence e on
    (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.version_id)
  where e.metric_key=p_metric and p.state='ready'
    and (p_filters->>'unit' is null or p_filters->>'unit'=(case when p.currency is not null then
      p.currency||':'||p.minor_scale else 'chips:'||p.tournament_id end))
)
select e.hand_id,e.seat_index,e.revision_id,e.outcome,e.supporting_sequences,e.numerator,e.denominator from evidence e where case p_bucket
 when 'exclusions' then e.outcome is not null
 when 'numerator' then e.outcome is null and e.numerator<>'0'
 else e.outcome is null and e.denominator<>'0' end
order by e.hand_id,e.seat_index offset greatest(0,least(p_offset,10000)) limit 24
$$;

revoke all on function public.persist_core_statistics(uuid,text,jsonb,text),public.statistics_pending(text,integer),
 public.statistics_population(text,jsonb),public.statistics_totals(text,jsonb),
 public.statistics_drill(text,jsonb,text,text,integer) from public,anon,authenticated;
grant execute on function public.persist_core_statistics(uuid,text,jsonb,text),public.statistics_pending(text,integer),
 public.statistics_population(text,jsonb),public.statistics_totals(text,jsonb),
 public.statistics_drill(text,jsonb,text,text,integer) to authenticated;
