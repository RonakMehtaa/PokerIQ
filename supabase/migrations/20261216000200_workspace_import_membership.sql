-- Match batches by stable hand ID. The outer population already resolves the active revision.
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
    else (p_filters->>'from' is null or a.occurred_at>=(p_filters->>'from')::timestamptz)
      and (p_filters->>'through' is null or a.occurred_at<(p_filters->>'through')::timestamptz) end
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
