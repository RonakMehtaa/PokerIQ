create or replace function poker_private.archive_store(p_job uuid,p_kind text,p_row jsonb)
returns text language plpgsql set search_path='' as $$
declare
  u uuid:=auth.uid(); spec jsonb:=poker_private.archive_spec(p_kind);
  portable uuid:=(p_row->>'id')::uuid; target uuid; present jsonb; row_values jsonb:=p_row;
  column_name text; target_table text; col_sql text; value_sql text; equality_sql text;
  src text; match_ids uuid[]; ignore_cols text[]:=array['id'];
begin
  if u is null or portable is null or spec is null or jsonb_typeof(p_row)<>'object'
     or p_row - array(select jsonb_array_elements_text(spec->'columns')) -
       (case when p_kind='source_artifacts' then array['_bytes','_storage_size'] else array[]::text[] end) <> '{}'::jsonb then
    raise check_violation;
  end if;
  if p_kind='hands' and exists(select 1 from poker_private.archive_deleted_hands d where d.owner_id=u and d.identity_hash in (
    poker_private.archive_hand_key(p_row->>'namespace',p_row->>'idempotency_key','idempotency'),
    poker_private.archive_hand_key(p_row->>'namespace',p_row->>'native_hand_id','native'))) then
    return 'conflict';
  end if;

  foreach column_name in array array(select jsonb_array_elements_text(spec->'money')) loop
    if row_values->>column_name is not null and (jsonb_typeof(row_values->column_name)<>'string'
      or row_values->>column_name !~ '^(0|[1-9][0-9]{0,18})$') then raise check_violation; end if;
  end loop;
  for column_name,target_table in select key,value from jsonb_each_text(spec->'references') loop
    src:=row_values->>column_name;
    if (p_kind='hands' and column_name='active_revision_id') or (p_kind='source_records' and column_name='hand_id') then
      row_values:=jsonb_set(row_values,array[column_name],'null');
    elsif src is not null then
      row_values:=jsonb_set(row_values,array[column_name],to_jsonb(poker_private.archive_mapped(p_job,target_table,src)));
    end if;
  end loop;
  target:=md5(u::text||'/pokeriq/v1/'||p_kind||'/'||portable::text)::uuid;
  row_values:=row_values||jsonb_build_object('id',target,'owner_id',u);
  if p_kind='source_artifacts' then
    if p_row->>'_bytes' is not null and ((p_row->>'_bytes' !~ '^[a-f0-9]+$' or length(p_row->>'_bytes') not between 2 and 2097152)
      or length(p_row->>'_bytes')%2<>0) then raise check_violation; end if;
    if p_row->>'_storage_size' is not null then
      if p_row->>'_bytes' is not null or (p_row->>'_storage_size')::int not between 1048577 and 12582912
        or not exists(select 1 from storage.objects o where o.bucket_id='hand-history-originals'
          and o.name=u::text||'/'||(p_row->>'content_sha256')||'.txt' and o.metadata->>'size'=p_row->>'_storage_size')
      then raise check_violation; end if;
    end if;
    row_values:=(row_values-'_bytes'-'_storage_size')||jsonb_build_object(
      'archive_metadata_only',p_row->>'_bytes' is null and p_row->>'_storage_size' is null,
      'original_bytes',case when p_row->>'_bytes' is not null then chr(92)||'x'||(p_row->>'_bytes') end,
      'storage_path',case when p_row->>'_storage_size' is not null then u::text||'/'||(p_row->>'content_sha256')||'.txt' end,
      'byte_size',(p_row->>'_storage_size')::int);

  end if;

  if p_kind in ('hand_revisions','hand_seats','hand_events','observed_cards','pots','pot_eligibility','pot_awards',
    'live_hand_observations','session_hand_memberships') then
    -- These rows are inserted only when publishing a new, locked hand graph.
    match_ids:='{}';
  else
    -- Prefer stable domain keys and consider UUIDs only as an additional same-installation match.
    select string_agg(format('x.%I %s incoming.%I',k,
      case when k in ('tournament_id','hand_id','player_id') and p_kind in ('sessions','user_notes')
        then 'is not distinct from' else '=' end,k),' and ')
    into equality_sql from jsonb_array_elements_text(spec->'keys') k;
    if p_kind='tournaments' and row_values->>'native_id' is null or
       p_kind='sessions' and row_values->>'started_at' is null then equality_sql:=null; end if;
    if p_kind='hands' and row_values->>'native_hand_id' is not null then
      equality_sql:='('||equality_sql||') or (x.namespace=incoming.namespace and x.native_hand_id=incoming.native_hand_id)';
    end if;
    execute format('select array(select x.id from public.%I x
        cross join jsonb_populate_record(null::public.%I,$4) incoming
        where x.owner_id=$1 and (x.id in ($2,$3) or (%s)) limit 2)',
       p_kind,p_kind,coalesce(equality_sql,'false')) into match_ids using u,portable,target,row_values;

  end if;
  if cardinality(match_ids)>1 then return 'conflict'; end if;
  if cardinality(match_ids)=1 then
    target:=match_ids[1];
    execute format('select poker_private.archive_projection($3,to_jsonb(x)) from public.%I x where owner_id=$1 and id=$2',p_kind)
      into present using u,target,p_kind;
    if p_kind='hands' then ignore_cols:=ignore_cols||array['active_revision_id'];
    elsif p_kind='source_records' then ignore_cols:=ignore_cols||array['hand_id'];
    end if;
    -- Comparing transformed values through the relation type normalizes dates and exact amounts.
    execute format('select poker_private.archive_projection($2,to_jsonb(x)) from jsonb_populate_record(null::public.%I,$1) x',p_kind)
      into row_values using row_values,p_kind;
    if present-ignore_cols is distinct from row_values-ignore_cols and p_kind not in
      ('player_identities','import_batches','source_artifacts','source_records','hands') then return 'conflict'; end if;
    if p_kind='source_records' and present->>'record_sha256' is distinct from row_values->>'record_sha256' then return 'conflict'; end if;
    insert into poker_private.archive_links values(u,p_job,p_kind,portable,target) on conflict do nothing;
    if present-ignore_cols is distinct from row_values-ignore_cols then
      return case when p_kind='hands' then 'existing' else 'conflict' end;
    end if;
    return case when p_kind='hands' then 'existing' else 'duplicate' end;
  end if;

  select string_agg(format('%I',col),',' order by col),string_agg(format('r.%I',col),',' order by col)
    into col_sql,value_sql from jsonb_object_keys(row_values) col;
  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I,$1) r',
    p_kind,col_sql,value_sql,p_kind) using row_values;
  insert into poker_private.archive_links values(u,p_job,p_kind,portable,target);
  return 'restored';
end
$$;
