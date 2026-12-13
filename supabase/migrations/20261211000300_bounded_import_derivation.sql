-- Exact graph amounts travel through the decimal-string views already used by replay.
create function public.poker_revision_graphs(p_revisions uuid[])
returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(jsonb_build_object(
  'hand',to_jsonb(h),'revision',to_jsonb(r),
  'sourceRecord',(select to_jsonb(x) from public.source_records x where (x.owner_id,x.id)=(r.owner_id,r.source_record_id)),
  'seats',coalesce((select jsonb_agg(to_jsonb(x) order by x.seat_index) from public.hand_seats_exact x where (x.owner_id,x.revision_id)=(r.owner_id,r.id)),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(to_jsonb(x) order by x.sequence) from (select * from public.hand_events_exact x
      where (x.owner_id,x.revision_id)=(r.owner_id,r.id) order by sequence limit 1024) x),'[]'::jsonb),
  'cards',coalesce((select jsonb_agg(to_jsonb(x)) from public.observed_cards x where (x.owner_id,x.revision_id)=(r.owner_id,r.id)),'[]'::jsonb),
  'pots',coalesce((select jsonb_agg(to_jsonb(x)) from public.pots_exact x where (x.owner_id,x.revision_id)=(r.owner_id,r.id)),'[]'::jsonb),
  'eligibility',coalesce((select jsonb_agg(to_jsonb(x)) from public.pot_eligibility x where (x.owner_id,x.revision_id)=(r.owner_id,r.id)),'[]'::jsonb),
  'awards',coalesce((select jsonb_agg(to_jsonb(x)) from public.pot_awards_exact x where (x.owner_id,x.revision_id)=(r.owner_id,r.id)),'[]'::jsonb),
  'diagnostics',coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from (select * from public.import_diagnostics x
      where (x.owner_id,x.revision_id)=(r.owner_id,r.id) order by id limit 1024) x),'[]'::jsonb)
)),'[]'::jsonb)
from public.hand_revisions_exact r join public.hands h on (h.owner_id,h.id)=(r.owner_id,r.hand_id)
where r.owner_id=(select auth.uid()) and h.active_revision_id is not null
  and cardinality(p_revisions) between 1 and 24 and r.id=any(p_revisions)
$$;

create function public.import_statistics_pending(p_batch uuid,p_version text,p_limit integer)
returns table(hand_id uuid,revision_id uuid,coverage text,source_record_id uuid,observed_metadata jsonb,observation jsonb)
language sql stable security invoker set search_path='' as $$
with membership as materialized (
  select distinct s.hand_id from public.import_batch_files f
  join public.import_file_records l on (l.owner_id,l.file_id)=(f.owner_id,f.id)
  join public.source_records s on (s.owner_id,s.id)=(l.owner_id,l.source_record_id)
  where f.owner_id=(select auth.uid()) and f.batch_id=p_batch and l.status in ('accepted','partial')
)
select a.hand_id,a.revision_id,a.coverage,a.source_record_id,a.observed_metadata,a.observation
from membership join public.statistics_active_hands a on a.hand_id=membership.hand_id
left join public.calculation_versions v on v.owner_id=a.owner_id and v.calculation_key='core_statistics' and v.version=p_version
left join public.metric_revision_runs r on (r.owner_id,r.revision_id,r.calculation_version_id)=(a.owner_id,a.revision_id,v.id)
where a.owner_id=(select auth.uid()) and r.revision_id is null
order by a.hand_id limit greatest(1,least(p_limit,24))
$$;

create function public.persist_import_statistics_window(p_version text,p_work jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare item jsonb;
declare saved integer:=0;
begin
  if jsonb_typeof(p_work) is distinct from 'array' or jsonb_array_length(p_work)>24
    then raise exception 'Invalid derivation window' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(p_work) loop
    begin
      perform public.persist_core_statistics((item->>'revision')::uuid,p_version,item->'rows',item->>'issue');
      if item->>'issue' is null then saved:=saved+1; end if;
    exception when insufficient_privilege or foreign_key_violation then
      -- The active revision may have been replaced while its evidence was computed.
      null;
    end;
  end loop;
  return saved;
end;
$$;

revoke all on function public.poker_revision_graphs(uuid[]),public.import_statistics_pending(uuid,text,integer),
  public.persist_import_statistics_window(text,jsonb) from public,anon;
grant execute on function public.poker_revision_graphs(uuid[]),public.import_statistics_pending(uuid,text,integer),
  public.persist_import_statistics_window(text,jsonb) to authenticated;
grant update(checkpoint) on public.import_batches to authenticated;
