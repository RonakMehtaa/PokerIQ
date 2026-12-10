-- Study annotations refer to immutable, sealed revisions and exact event sequences.
create table public.hand_study_reviews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  hand_id uuid not null,
  revision_id uuid not null,
  sealed boolean generated always as (true) stored,
  reviewed_at timestamptz not null default now(),
  unique(owner_id, revision_id),
  foreign key(owner_id,hand_id,revision_id,sealed)
    references public.hand_revisions(owner_id,hand_id,id,sealed) on delete cascade
);
create table public.hand_study_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  hand_id uuid not null,
  revision_id uuid not null,
  sealed boolean generated always as (true) stored,
  street public.poker_street,
  event_sequence integer,
  body text not null check(length(btrim(body)) between 1 and 4000),
  updated_at timestamptz not null default now(),
  check(street is not null or event_sequence is not null),
  check(street is null or event_sequence is null),
  unique nulls not distinct(owner_id,revision_id,street,event_sequence),
  foreign key(owner_id,hand_id,revision_id,sealed)
    references public.hand_revisions(owner_id,hand_id,id,sealed) on delete cascade,
  foreign key(owner_id,revision_id,event_sequence)
    references public.hand_events(owner_id,revision_id,sequence) on delete cascade
);
create index hand_study_notes_by_hand on public.hand_study_notes(owner_id,hand_id,updated_at desc);
create index hand_study_reviews_by_hand on public.hand_study_reviews(owner_id,hand_id);
alter table public.hand_study_notes enable row level security;
alter table public.hand_study_reviews enable row level security;
revoke all on public.hand_study_notes,public.hand_study_reviews from public,anon,authenticated;
grant select,delete on public.hand_study_notes,public.hand_study_reviews to authenticated;
grant insert(hand_id,revision_id,street,event_sequence,body),update(body,updated_at) on public.hand_study_notes to authenticated;
grant insert(hand_id,revision_id),update(reviewed_at) on public.hand_study_reviews to authenticated;
create policy owner_study_notes on public.hand_study_notes to authenticated
  using (owner_id=(select auth.uid()))
  with check (owner_id=(select auth.uid()) and exists(
    select 1 from public.statistics_active_hands p where p.owner_id=hand_study_notes.owner_id and p.hand_id=hand_study_notes.hand_id
  ));
create policy owner_study_reviews on public.hand_study_reviews to authenticated
  using (owner_id=(select auth.uid()))
  with check (owner_id=(select auth.uid()) and exists(
    select 1 from public.statistics_active_hands p where p.owner_id=hand_study_reviews.owner_id and p.hand_id=hand_study_reviews.hand_id
  ));

create view public.replay_library with(security_invoker=true) as
select l.*,r.reviewed_at,coalesce(streets.observed,'{}') observed_streets
from public.hand_library l
join public.statistics_active_hands a on (a.owner_id,a.hand_id)=(l.owner_id,l.id)
left join public.hand_study_reviews r on (r.owner_id,r.revision_id)=(l.owner_id,l.revision_id)
left join lateral (
 select array_agg(distinct e.street::text) observed from public.hand_events e
 where (e.owner_id,e.revision_id)=(l.owner_id,l.revision_id)
) streets on true;
revoke all on public.replay_library from public,anon,authenticated;
grant select on public.replay_library to authenticated;

-- Page the same evidence populations used by the source reports.
create function public.statistics_drill_matches(p_version text,p_filters jsonb,p_metric text,p_bucket text)
returns table(hand_id uuid,seat_index smallint,revision_id uuid,outcome text,supporting_sequences integer[],numerator text,denominator text,opportunity_key text)
language sql stable security invoker set search_path='' as $$
with evidence as (
  select p.hand_id,p.seat_index,p.revision_id,e.opportunity_key,e.supporting_sequences,e.numerator::text,e.denominator::text,
    case when e.coverage not in ('complete_import','partial_import','invalid') and
       p_filters->>'sample' is distinct from 'descriptive' and
       e.metric_key not in ('net','awards','contributions','returns','wins','losses','break_even','average_net','bb100','reported_net')
       then 'non_representative_sample' else e.exclusion_reason end outcome
  from public.statistics_scoped_population(p_version,p_filters) p join public.metric_evidence e on
    (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.version_id)
  where e.metric_key=p_metric and p.state='ready'
    and e.metric_key<>'advanced_context'
    and (p_version<>'advanced-nlhe-1'
      or (p_filters->>'street' is null or e.evidence_context->>'street'=p_filters->>'street')
      and (p_filters->>'relative' is null or e.evidence_context->>'relative'=p_filters->>'relative' and e.evidence_context->>'street'<>'preflop')
      and (p_filters->>'stealPosition' is null or e.evidence_context->>'stealPosition'=p_filters->>'stealPosition'))
    and (p_filters->>'unit' is null or p_filters->>'unit'=(case when p.currency is not null then
      p.currency||':'||p.minor_scale else 'chips:'||p.tournament_id end))
)
select e.hand_id,e.seat_index,e.revision_id,e.outcome,e.supporting_sequences,e.numerator,e.denominator,e.opportunity_key from evidence e where case p_bucket
 when 'exclusions' then e.outcome is not null
 when 'numerator' then e.outcome is null and e.numerator<>'0'
 else e.outcome is null and e.denominator<>'0' end
$$;
create or replace function public.statistics_drill(p_version text,p_filters jsonb,p_metric text,p_bucket text,p_offset integer default 0)
returns table(hand_id uuid,seat_index smallint,revision_id uuid,outcome text,supporting_sequences integer[],numerator text,denominator text)
language sql stable security invoker set search_path='' as $$
select m.hand_id,m.seat_index,m.revision_id,m.outcome,m.supporting_sequences,m.numerator,m.denominator from public.statistics_drill_matches(p_version,p_filters,p_metric,p_bucket) m
order by m.hand_id,m.seat_index,m.opportunity_key offset greatest(0,least(p_offset,10000)) limit 24
$$;
create function public.study_hand_matches(p_filters jsonb,p_subject text)
returns table(hand_id uuid,revision_id uuid,native_id text,occurred_at timestamptz,seat_index smallint,"position" text,
  starting text,coverage text,mode text)
language sql stable security invoker set search_path='' as $$
select p.hand_id,p.revision_id,h.native_hand_id,p.occurred_at,p.seat_index,p.position,p.starting,p.coverage,p.mode
from public.study_population(p_filters,array[p_subject]) p join public.hands h on (h.owner_id,h.id)=(p.owner_id,p.hand_id)
where p_filters->>'relative' is null or p.advanced_state='ready' and exists(
  select 1 from public.metric_evidence e
  where (e.owner_id,e.revision_id,e.seat_index,e.calculation_version_id)=(p.owner_id,p.revision_id,p.seat_index,p.advanced_id)
    and e.evidence_context->>'relative'=p_filters->>'relative' and e.evidence_context->>'street' in ('flop','turn','river')
    and (p_filters->>'street' is null or e.evidence_context->>'street'=p_filters->>'street')
)
$$;
create or replace function public.study_hands(p_filters jsonb,p_subject text,p_offset integer)
returns table(hand_id uuid,revision_id uuid,native_id text,occurred_at timestamptz,seat_index smallint,"position" text,
  starting text,coverage text,mode text)
language sql stable security invoker set search_path='' as $$
select m.* from public.study_hand_matches(p_filters,p_subject) m
order by m.occurred_at desc nulls last,m.hand_id,m.seat_index offset greatest(0,least(p_offset,10000)) limit 25
$$;
revoke all on function public.statistics_drill_matches(text,jsonb,text,text), public.study_hand_matches(jsonb,text) from public,anon,authenticated;
grant execute on function public.statistics_drill_matches(text,jsonb,text,text), public.study_hand_matches(jsonb,text) to authenticated;

create function public.replay_evidence_queue(p_version text,p_filters jsonb,p_player text,p_metric text,p_bucket text,p_offset integer,p_limit integer)
returns jsonb language sql stable security invoker set search_path='' as $$
with picked as (
  select hand_id,revision_id,min(supporting_sequences[1]) anchor,null::timestamptz occurred
  from public.statistics_drill_matches(p_version,p_filters,p_metric,p_bucket)
  where p_metric<>'' group by hand_id,revision_id
  union all
  select hand_id,revision_id,null,occurred_at from public.study_hand_matches(p_filters,p_player)
  where p_metric=''
), numbered as materialized (
  select p.*,row_number() over(order by occurred desc nulls last,p.hand_id)-1 idx,
    r.reviewed_at is not null reviewed, l.native_hand_id,l.session_name,l.occurred_at
  from picked p join public.hand_library l on l.id=p.hand_id
  left join public.hand_study_reviews r on (r.owner_id,r.revision_id)=(l.owner_id,p.revision_id)
), page as (
  select * from numbered order by idx offset greatest(0,least(p_offset,1000000)) limit greatest(1,least(p_limit,24))
)
select jsonb_build_object('total',(select count(*) from numbered),'reviewed',(select count(*) from numbered where reviewed),
  'rows',coalesce((select jsonb_agg(to_jsonb(page) order by idx) from page),'[]'))
$$;
revoke all on function public.replay_evidence_queue(text,jsonb,text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.replay_evidence_queue(text,jsonb,text,text,text,integer,integer) to authenticated;

create function public.set_study_review(p_hand uuid,p_revision uuid,p_reviewed boolean)
returns void language sql security invoker set search_path='' as $$
  insert into public.hand_study_reviews(hand_id,revision_id)
  select p_hand,p_revision where p_reviewed
  on conflict(owner_id,revision_id) do update set reviewed_at=now();
  delete from public.hand_study_reviews where not p_reviewed and owner_id=(select auth.uid())
    and hand_id=p_hand and revision_id=p_revision
$$;
create function public.set_study_observation(p_hand uuid,p_revision uuid,p_street public.poker_street,p_sequence integer,p_body text)
returns void language sql security invoker set search_path='' as $$
  insert into public.hand_study_notes(hand_id,revision_id,street,event_sequence,body)
  select p_hand,p_revision,p_street,p_sequence,p_body where length(btrim(p_body))>0
  on conflict(owner_id,revision_id,street,event_sequence) do update set body=excluded.body,updated_at=now();
  delete from public.hand_study_notes where length(btrim(p_body))=0 and owner_id=(select auth.uid())
    and hand_id=p_hand and revision_id=p_revision
    and street is not distinct from p_street and event_sequence is not distinct from p_sequence
$$;
revoke all on function public.set_study_review(uuid,uuid,boolean), public.set_study_observation(uuid,uuid,public.poker_street,integer,text) from public,anon,authenticated;
grant execute on function public.set_study_review(uuid,uuid,boolean), public.set_study_observation(uuid,uuid,public.poker_street,integer,text) to authenticated;

-- Extend portable backups while keeping the original serialization and restore rules.
alter function poker_private.archive_spec(text) rename to archive_base_spec;
create function poker_private.archive_spec(p_table text)
returns jsonb language sql immutable set search_path='' as $$
select case p_table
  when 'hand_study_notes' then '{"columns":["id","hand_id","revision_id","street","event_sequence","body","updated_at"],"money":[],"references":{"hand_id":"hands","revision_id":"hand_revisions"},"keys":["revision_id","street","event_sequence"]}'::jsonb
  when 'hand_study_reviews' then '{"columns":["id","hand_id","revision_id","reviewed_at"],"money":[],"references":{"hand_id":"hands","revision_id":"hand_revisions"},"keys":["revision_id"]}'::jsonb
  else poker_private.archive_base_spec(p_table) end
$$;
alter function public.archive_snapshot(boolean) rename to archive_base_snapshot;
revoke all on function public.archive_base_snapshot(boolean) from public,anon,authenticated;
create function public.archive_snapshot(p_originals boolean default true)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare u uuid:=auth.uid(); previous jsonb; annotations jsonb; reviews jsonb;
begin
  if u is null then raise insufficient_privilege; end if;
  previous:=public.archive_base_snapshot(p_originals);
  select coalesce(jsonb_agg(to_jsonb(s)-array['owner_id','sealed'] order by s.id),'[]')
    into annotations from (select * from public.hand_study_notes where owner_id=u limit 250001) s;
  select coalesce(jsonb_agg(to_jsonb(s)-array['owner_id','sealed'] order by s.id),'[]')
    into reviews from (select * from public.hand_study_reviews where owner_id=u limit 250001) s;
  if (select sum(jsonb_array_length(value)) from jsonb_each(previous))+jsonb_array_length(annotations)+jsonb_array_length(reviews)>250000 then
    raise exception 'Archive record limit exceeded' using errcode='54000';
  end if;
  previous:=previous||jsonb_build_object('hand_study_notes',annotations,'hand_study_reviews',reviews);
  if pg_column_size(previous)>100663296 then raise exception 'Archive data exceeds the unpacked limit' using errcode='54000'; end if;
  return previous;
end
$$;
revoke all on function public.archive_snapshot(boolean) from public,anon,authenticated;
grant execute on function public.archive_snapshot(boolean) to authenticated;

alter function poker_private.archive_group(uuid,jsonb) rename to archive_base_group;
create function poker_private.archive_group(p_job uuid,p_item jsonb)
returns text language plpgsql set search_path='' as $$
declare item jsonb:=p_item->'row'; children jsonb:=p_item->'children';
  kind text:=p_item->>'kind'; outcome text; child text; entry jsonb;
begin
  if kind in ('hand_study_notes','hand_study_reviews') then raise check_violation; end if;
  outcome:=poker_private.archive_base_group(p_job,p_item);
  if kind='hands' and outcome='restored' then
    foreach child in array array['hand_study_notes','hand_study_reviews'] loop
      for entry in select value from jsonb_array_elements(children->child) loop
        if entry->>'hand_id' is distinct from item->>'id' then raise check_violation; end if;
        if poker_private.archive_store(p_job,child,entry)<>'restored' then raise check_violation; end if;
      end loop;
    end loop;
  end if;
  return outcome;
end
$$;
