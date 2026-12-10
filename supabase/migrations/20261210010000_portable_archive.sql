-- Portable v1 account archives. All archive operations derive tenant from auth.uid().
alter table public.source_artifacts add column archive_metadata_only boolean not null default false;
alter table public.source_artifacts drop constraint source_artifact_backing;
alter table public.source_artifacts add constraint source_artifact_backing check (
  (archive_metadata_only and original_bytes is null and storage_path is null and byte_size is null)
  or (not archive_metadata_only and (
    (storage_path is null and original_bytes is not null and byte_size is null) or
    (original_bytes is null and storage_path = owner_id::text || '/' || content_sha256 || '.txt'
       and byte_size is not null and byte_size between 1 and 1048576 and storage_path is not null)))
);

create table public.archive_restore_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  size integer not null check(size between 1 and 41943040),
  fingerprint text check(fingerprint ~ '^[a-f0-9]{64}$'),
  state text not null default 'uploaded' check(state in ('uploaded','preview','restoring','complete')),
  next_chunk integer not null default 0,
  chunk_count integer not null default 0,
  staged_bytes bigint not null default 0 check(staged_bytes between 0 and 167772160),
  summary jsonb not null default '{}',
  results jsonb not null default '{"restored":0,"duplicate":0,"conflict":0,"missing":0,"invalid":0,"issues":[]}',
  created_at timestamptz not null default now(),
  last_accessed timestamptz not null default now(),
  unique(owner_id,id)
);
create index archive_jobs_recent on public.archive_restore_jobs(owner_id,created_at desc);
create index archive_sessions_identity on public.sessions(owner_id,namespace,mode,hero_player_id,started_at);
create table poker_private.archive_chunks (
  owner_id uuid not null,
  job_id uuid not null,
  part integer not null check(part between 0 and 4095),
  payload jsonb not null check(jsonb_typeof(payload)='array' and jsonb_array_length(payload) between 1 and 200
    and octet_length(payload::text)<=3145728),
  primary key(owner_id,job_id,part),
  foreign key(owner_id,job_id) references public.archive_restore_jobs(owner_id,id) on delete cascade
);
create table poker_private.archive_links (
  owner_id uuid not null,
  job_id uuid not null,
  kind text not null,
  source_id uuid not null,
  target_id uuid not null,
  primary key(owner_id,job_id,kind,source_id),
  foreign key(owner_id,job_id) references public.archive_restore_jobs(owner_id,id) on delete cascade
);
create table poker_private.archive_deleted_hands (
  owner_id uuid not null references public.profiles(id) on delete cascade,
  identity_hash text not null,
  primary key(owner_id,identity_hash)
);
alter table public.archive_restore_jobs enable row level security;
alter table poker_private.archive_chunks enable row level security;
alter table poker_private.archive_links enable row level security;
alter table poker_private.archive_deleted_hands enable row level security;
revoke all on public.archive_restore_jobs from public,anon,authenticated;
grant select on public.archive_restore_jobs to authenticated;
create policy archive_job_owner on public.archive_restore_jobs for select to authenticated using(owner_id=(select auth.uid()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('pokeriq-archives','pokeriq-archives',false,41943040,array['application/zip']);
create policy archive_object_read on storage.objects for select to authenticated
 using(bucket_id='pokeriq-archives' and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f-]{36}[-a-z]*\.zip$'));
create policy archive_object_write on storage.objects for insert to authenticated
 with check(bucket_id='pokeriq-archives' and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f-]{36}[-a-z]*\.zip$'));
create policy archive_object_cleanup on storage.objects for delete to authenticated
 using(bucket_id='pokeriq-archives' and name ~ ('^'||(select auth.uid())::text||'/[0-9a-f-]{36}[-a-z]*\.zip$'));

create function poker_private.archive_spec(p_table text)
returns jsonb language sql immutable set search_path='' as $$
  select case p_table
    when 'import_batches' then '{"columns":["id","namespace","idempotency_key","requested_parser_version","status","created_at"],"money":[],"references":{},"keys":["namespace","idempotency_key"]}'::jsonb
    when 'player_identities' then '{"columns":["id","namespace","source_key","alias"],"money":[],"references":{},"keys":["namespace","source_key"]}'::jsonb
    when 'player_source_identifiers' then '{"columns":["id","namespace","player_id","identifier_kind","identifier"],"money":[],"references":{"player_id":"player_identities"},"keys":["namespace","identifier_kind","identifier"]}'::jsonb
    when 'hero_mappings' then '{"columns":["id","namespace","player_id"],"money":[],"references":{"player_id":"player_identities"},"keys":["namespace","player_id"]}'::jsonb
    when 'tournaments' then '{"columns":["id","namespace","native_id","label","started_at","source_timezone","source_offset_minutes"],"money":[],"references":{},"keys":["namespace","native_id"]}'::jsonb
    when 'source_artifacts' then '{"columns":["id","import_batch_id","content_sha256","file_name","declared_format","provenance_attestation","created_at"],"money":[],"references":{"import_batch_id":"import_batches"},"keys":["content_sha256"]}'::jsonb
    when 'sessions' then '{"columns":["id","namespace","mode","hero_player_id","label","started_at","ended_at","timezone","currency","minor_scale","tournament_id","grouping_version"],"money":[],"references":{"hero_player_id":"player_identities","tournament_id":"tournaments"},"keys":["namespace","mode","hero_player_id","started_at","tournament_id"]}'::jsonb
    when 'live_session_details' then '{"columns":["id","session_id","hero_player_id","namespace","mode","version","settings"],"money":[],"references":{"session_id":"sessions","hero_player_id":"player_identities"},"keys":["session_id"]}'::jsonb
    when 'source_records' then '{"columns":["id","artifact_id","hand_id","record_key","record_sha256","byte_from","byte_to","document_pointer","parser","parser_version","status","observed_metadata"],"money":[],"references":{"artifact_id":"source_artifacts","hand_id":"hands"},"keys":["artifact_id","record_key"]}'::jsonb
    when 'hands' then '{"columns":["id","namespace","native_hand_id","idempotency_key","mode","active_revision_id"],"money":[],"references":{"active_revision_id":"hand_revisions"},"keys":["namespace","idempotency_key"]}'::jsonb
    when 'hand_revisions' then '{"columns":["id","hand_id","namespace","mode","revision_no","previous_revision_id","status","source_record_id","origin","occurred_at","source_timezone","source_offset_minutes","capacity","button_seat","hero_seat","small_blind","big_blind","ante","forced_bet_rules","runout_count","currency","minor_scale","tournament_id","created_at"],"money":["small_blind","big_blind","ante"],"references":{"hand_id":"hands","previous_revision_id":"hand_revisions","source_record_id":"source_records","tournament_id":"tournaments"},"keys":[]}'::jsonb
    when 'hand_seats' then '{"columns":["id","revision_id","capacity","seat_index","player_id","position","position_version","dealt_in","starting_stack","ending_stack"],"money":["starting_stack","ending_stack"],"references":{"revision_id":"hand_revisions","player_id":"player_identities"},"keys":[]}'::jsonb
    when 'hand_events' then '{"columns":["id","revision_id","sequence","street","kind","seat_index","forced_bet","contributed","raise_to","all_in","returned","runout","source_record_id","byte_from","byte_to"],"money":["contributed","raise_to","returned"],"references":{"revision_id":"hand_revisions","source_record_id":"source_records"},"keys":[]}'::jsonb
    when 'observed_cards' then '{"columns":["id","revision_id","seat_index","runout","slot","card","visibility","first_observed_sequence","source_record_id","byte_from","byte_to"],"money":[],"references":{"revision_id":"hand_revisions","source_record_id":"source_records"},"keys":[]}'::jsonb
    when 'pots' then '{"columns":["id","revision_id","pot_index","gross","rake","fees","eligibility_known","attribution","derivation_version"],"money":["gross","rake","fees"],"references":{"revision_id":"hand_revisions"},"keys":[]}'::jsonb
    when 'pot_eligibility' then '{"columns":["id","revision_id","pot_id","seat_index"],"money":[],"references":{"revision_id":"hand_revisions","pot_id":"pots"},"keys":[]}'::jsonb
    when 'pot_awards' then '{"columns":["id","revision_id","pot_id","seat_index","runout","amount"],"money":["amount"],"references":{"revision_id":"hand_revisions","pot_id":"pots"},"keys":[]}'::jsonb
    when 'session_hand_memberships' then '{"columns":["id","session_id","hand_id","hero_player_id","namespace","mode","manual_override"],"money":[],"references":{"session_id":"sessions","hand_id":"hands","hero_player_id":"player_identities"},"keys":["hand_id","hero_player_id"]}'::jsonb
    when 'live_hand_observations' then '{"columns":["id","session_id","hand_id","revision_id","request_id","coverage","observation","created_at"],"money":[],"references":{"session_id":"sessions","hand_id":"hands","revision_id":"hand_revisions"},"keys":[]}'::jsonb
    when 'hand_conflict_resolutions' then '{"columns":["id","source_record_id","hand_id","revision_id","decision","decided_at"],"money":[],"references":{"source_record_id":"source_records","hand_id":"hands","revision_id":"hand_revisions"},"keys":["source_record_id"]}'::jsonb
    when 'tournament_entries' then '{"columns":["id","tournament_id","player_id","entry_number","finish","paid_finish","currency","minor_scale","buy_in","fees","payouts","refunds","bounties","source_record_id"],"money":["buy_in","fees","payouts","refunds","bounties"],"references":{"tournament_id":"tournaments","player_id":"player_identities","source_record_id":"source_records"},"keys":["tournament_id","player_id","entry_number"]}'::jsonb
    when 'import_batch_files' then '{"columns":["id","batch_id","file_index","file_name","byte_size","content_sha256","artifact_id","status","source_format","file_issue","duplicate_file","record_count","next_record"],"money":[],"references":{"batch_id":"import_batches","artifact_id":"source_artifacts"},"keys":["batch_id","file_index"]}'::jsonb
    when 'import_file_records' then '{"columns":["id","file_id","record_index","source_record_id","status"],"money":[],"references":{"file_id":"import_batch_files","source_record_id":"source_records"},"keys":["file_id","record_index"]}'::jsonb
    when 'import_diagnostics' then '{"columns":["id","import_batch_id","source_record_id","revision_id","severity","code","path","message"],"money":[],"references":{"import_batch_id":"import_batches","source_record_id":"source_records","revision_id":"hand_revisions"},"keys":[]}'::jsonb
    when 'user_notes' then '{"columns":["id","player_id","hand_id","body","created_at","tags"],"money":[],"references":{"player_id":"player_identities","hand_id":"hands"},"keys":["hand_id","player_id","body","tags","created_at"]}'::jsonb
    when 'saved_report_definitions' then '{"columns":["id","name","definition_version","definition","created_at"],"money":[],"references":{},"keys":["name","definition_version","definition"]}'::jsonb
  end
$$;

create function poker_private.archive_projection(p_table text,p_row jsonb)
returns jsonb language sql immutable strict set search_path='' as $$
  select jsonb_object_agg(k,case when p_row->k <> 'null'::jsonb and spec->'money' ? k
    then to_jsonb(p_row->>k) else coalesce(p_row->k,'null'::jsonb) end)
  from (select poker_private.archive_spec(p_table) spec) s
  cross join jsonb_array_elements_text(spec->'columns') k
$$;

-- One STABLE call gives every relation, count and original pointer the same MVCC snapshot.
create function public.archive_snapshot(p_originals boolean default true)
returns jsonb language plpgsql stable security definer set search_path='' set timezone='UTC' as $$
declare u uuid:=auth.uid(); result jsonb:='{}'; t text; data jsonb; total integer:=0; n integer; projection text; extra text;
  table_list constant text[] := array['import_batches','player_identities','player_source_identifiers','hero_mappings','tournaments','source_artifacts','sessions','live_session_details','source_records','hands','hand_revisions','hand_seats','hand_events','observed_cards','pots','pot_eligibility','pot_awards','session_hand_memberships','live_hand_observations','hand_conflict_resolutions','tournament_entries','import_batch_files','import_file_records','import_diagnostics','user_notes','saved_report_definitions'];
begin
  if u is null then raise insufficient_privilege; end if;
  foreach t in array table_list loop
    execute format('select count(*) from (select 1 from public.%I where owner_id=$1 limit 250001) x',t) into n using u;
    total:=total+n;
    if total>250000 then raise exception 'Archive record limit exceeded' using errcode='54000'; end if;
    -- Compile the fixed column projection once per relation. Exact amounts are cast in PostgreSQL.
    select string_agg(format('%L,x.%I%s',k,k,case when spec->'money' ? k then '::text' else '' end),',')
      into projection from (select poker_private.archive_spec(t) spec) s
      cross join jsonb_array_elements_text(spec->'columns') k;
    extra:=case t
      when 'source_artifacts' then $projection$
        || case when $2 and not x.archive_metadata_only and not exists (
          select 1 from public.source_records sr where (sr.owner_id,sr.artifact_id)=($1,x.id)
            and sr.hand_id is null and sr.status in ('accepted','partial','duplicate','conflict')
        ) then jsonb_build_object('storage_path',x.storage_path,'original_bytes',x.original_bytes) else '{}' end
      $projection$
      when 'source_records' then $projection$
        || case when x.hand_id is null and x.status in ('accepted','partial','duplicate','conflict')
          then '{"observed_metadata":{}}'::jsonb else '{}' end
      $projection$
      else '' end;
    execute format('select coalesce(jsonb_agg(jsonb_build_object(%s) %s order by x.id),''[]'')
        from public.%I x where owner_id=$1 %s',projection,extra,t,
        case when t='hand_revisions' then 'and sealed' else '' end)
      into data using u,p_originals;
    result:=result||jsonb_build_object(t,data);
    if pg_column_size(result)>100663296 then raise exception 'Archive data exceeds the unpacked limit' using errcode='54000'; end if;
  end loop;
  return result;
end
$$;

-- History is absent after a hard delete. Keep only scoped hashes to prevent resurrection by an older merge.
create function poker_private.archive_hand_key(p_namespace text,p_key text,p_type text)
returns text language sql immutable strict set search_path='' as $$
  select encode(sha256(convert_to(jsonb_build_array(p_namespace,p_type,p_key)::text,'UTF8')),'hex')
$$;
create function poker_private.archive_capture_deletion()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.profiles where id=old.owner_id) then return old; end if;
  insert into poker_private.archive_deleted_hands(owner_id,identity_hash)
    select old.owner_id,k from (values
      (poker_private.archive_hand_key(old.namespace,old.idempotency_key,'idempotency')),
      (poker_private.archive_hand_key(old.namespace,old.native_hand_id,'native'))) x(k)
    where k is not null on conflict do nothing;
  return old;
end
$$;
create trigger archive_capture_hand_deletion after delete on public.hands
for each row execute function poker_private.archive_capture_deletion();

create function poker_private.archive_mapped(p_job uuid,p_kind text,p_source text)
returns uuid language plpgsql volatile strict set search_path='' as $$
declare target uuid;
begin
  select target_id into target from poker_private.archive_links
  where owner_id=auth.uid() and job_id=p_job and kind=p_kind and source_id=p_source::uuid;
  if target is null then raise no_data_found; end if;
  return target;
end
$$;

create function poker_private.archive_store(p_job uuid,p_kind text,p_row jsonb)
returns text language plpgsql set search_path='' as $$
declare
  u uuid:=auth.uid(); spec jsonb:=poker_private.archive_spec(p_kind);
  portable uuid:=(p_row->>'id')::uuid; target uuid; present jsonb; row_values jsonb:=p_row;
  column_name text; target_table text; col_sql text; value_sql text; equality_sql text;
  src text; match_ids uuid[]; ignore_cols text[]:=array['id'];
begin
  if u is null or portable is null or spec is null or jsonb_typeof(p_row)<>'object'
     or p_row - array(select jsonb_array_elements_text(spec->'columns')) -
       (case when p_kind='source_artifacts' then array['_bytes'] else array[]::text[] end) <> '{}'::jsonb then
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
    row_values:=(row_values-'_bytes')||jsonb_build_object('archive_metadata_only',p_row->>'_bytes' is null,
      'original_bytes',case when p_row->>'_bytes' is not null then chr(92)||'x'||(p_row->>'_bytes') end);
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

create function poker_private.archive_group(p_job uuid,p_item jsonb)
returns text language plpgsql set search_path='' as $$
declare u uuid:=auth.uid(); kind text:=p_item->>'kind'; item jsonb:=p_item->'row'; children jsonb:=p_item->'children';
  outcome text; entry jsonb; child text; h uuid; r uuid; current_revision uuid; input_revision jsonb;
  source_hash text; target_hash text; linked_revision uuid;
begin
  if kind in ('hand_revisions','hand_seats','hand_events','observed_cards','pots','pot_eligibility','pot_awards',
    'live_session_details','live_hand_observations','session_hand_memberships') then raise check_violation; end if;
  outcome:=poker_private.archive_store(p_job,kind,item);

  if kind='hands' and outcome in ('restored','existing') then
    h:=poker_private.archive_mapped(p_job,'hands',item->>'id');
    if outcome='existing' then
      select active_revision_id into current_revision from public.hands where owner_id=u and id=h;
      if current_revision in ((item->>'active_revision_id')::uuid,
          md5(u::text||'/pokeriq/v1/hand_revisions/'||(item->>'active_revision_id'))::uuid) then
        insert into poker_private.archive_links(owner_id,job_id,kind,source_id,target_id)
        select u,p_job,'hand_revisions',(v->>'id')::uuid,r.id
        from jsonb_array_elements(children->'hand_revisions') v
        join public.hand_revisions r on r.owner_id=u and r.hand_id=h and r.id in (
          (v->>'id')::uuid,md5(u::text||'/pokeriq/v1/hand_revisions/'||(v->>'id'))::uuid)
        on conflict do nothing;
        return 'duplicate';
      end if;
      -- Independently imported first revisions can match exactly by source fingerprint.
      select v into input_revision from jsonb_array_elements(children->'hand_revisions') v
        where v->>'id'=item->>'active_revision_id';
      if input_revision->>'origin'='import' and input_revision->>'revision_no'='1' and
          jsonb_array_length(children->'hand_revisions')=1 then
        select sr.record_sha256 into source_hash from public.source_records sr where sr.owner_id=u and
          sr.id=poker_private.archive_mapped(p_job,'source_records',input_revision->>'source_record_id');
        select sr.record_sha256 into target_hash from public.hand_revisions v
          join public.source_records sr on (sr.owner_id,sr.id)=(v.owner_id,v.source_record_id)
          where v.owner_id=u and v.id=current_revision and v.revision_no=1 and v.origin='import';
        if source_hash is not null and source_hash=target_hash then
          insert into poker_private.archive_links values(u,p_job,'hand_revisions',(input_revision->>'id')::uuid,current_revision)
            on conflict do nothing;
          return 'duplicate';
        end if;
      end if;
      return 'conflict';
    end if;

    -- Restore every revision and its evidence while unsealed, then publish the archived active pointer.
    foreach child in array array['hand_revisions','hand_seats','hand_events','observed_cards','pots','pot_eligibility','pot_awards'] loop
      for entry in select value from jsonb_array_elements(children->child) loop
        if child='hand_revisions' and entry->>'hand_id' is distinct from item->>'id' then raise check_violation; end if;
        if child<>'hand_revisions' then
          linked_revision:=poker_private.archive_mapped(p_job,'hand_revisions',entry->>'revision_id');
          if not exists (select 1 from public.hand_revisions v
            where v.owner_id=u and v.hand_id=h and v.id=linked_revision)
            then raise check_violation;
          end if;
        end if;
        if poker_private.archive_store(p_job,child,entry)<>'restored' then raise check_violation; end if;
      end loop;
    end loop;
    r:=poker_private.archive_mapped(p_job,'hand_revisions',item->>'active_revision_id');
    if r is null then raise check_violation; end if;
    for entry in select value from jsonb_array_elements(children->'hand_revisions') order by (value->>'revision_no')::integer loop
      linked_revision:=poker_private.archive_mapped(p_job,'hand_revisions',entry->>'id');
      if entry->>'hero_seat' is not null and not exists(
        select 1 from public.hand_seats where owner_id=u and revision_id=linked_revision
          and seat_index=(entry->>'hero_seat')::smallint) then raise foreign_key_violation; end if;
      update public.hand_revisions set sealed=true where owner_id=u and id=linked_revision and hand_id=h;
    end loop;
    update public.hands set active_revision_id=r where owner_id=u and id=h;
    for entry in select value from jsonb_array_elements(children->'linked_sources') loop
      linked_revision:=poker_private.archive_mapped(p_job,'source_records',entry #>> '{}');
      update public.source_records sr set hand_id=h where sr.owner_id=u and sr.hand_id is null and sr.id=linked_revision;
    end loop;
    foreach child in array array['session_hand_memberships','live_hand_observations','user_notes'] loop
      for entry in select value from jsonb_array_elements(children->child) loop
        if entry->>'hand_id' is distinct from item->>'id' then raise check_violation; end if;
        if poker_private.archive_store(p_job,child,entry)<>'restored' then raise check_violation; end if;
      end loop;
    end loop;
  elsif kind='sessions' then
    for entry in select value from jsonb_array_elements(children->'live_session_details') loop
      if entry->>'session_id' is distinct from item->>'id' then raise check_violation; end if;
      if outcome in ('restored','duplicate') then
        child:=poker_private.archive_store(p_job,'live_session_details',entry);
        if child='conflict' then return 'conflict'; end if;
        if outcome='restored' and child<>'restored' then raise check_violation; end if;
      end if;
    end loop;
  end if;
  return outcome;
end
$$;

create function public.archive_start(p_size integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v uuid;
begin
  if u is null then raise insufficient_privilege; end if;
  -- Chunks and crosswalks inherit the job's bounded staging lifetime.
  delete from public.archive_restore_jobs where owner_id=u and last_accessed<now()-interval '7 days';
  if (select count(*) from public.archive_restore_jobs where owner_id=u and state<>'complete')>=12 then
    raise exception 'Too many restore jobs' using errcode='54000';
  end if;
  insert into public.archive_restore_jobs(owner_id,size) values(u,p_size) returning id into v;
  return v;
end
$$;

create function public.archive_stage(p_id uuid,p_fingerprint text,p_part integer,p_payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); j public.archive_restore_jobs; inserted integer; bytes integer:=octet_length(p_payload::text);
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text||'/archive-staging',0));
  select * into j from public.archive_restore_jobs where owner_id=u and id=p_id for update;
  if not found or j.state<>'uploaded' or j.fingerprint is not null and j.fingerprint<>p_fingerprint then
    raise insufficient_privilege; end if;
  if p_fingerprint is null then raise check_violation; end if;
  if j.fingerprint is null then
    update public.archive_restore_jobs set fingerprint=p_fingerprint,last_accessed=now() where owner_id=u and id=p_id;
  end if;
  insert into poker_private.archive_chunks(owner_id,job_id,part,payload) values(u,p_id,p_part,p_payload)
  on conflict do nothing;
  get diagnostics inserted=row_count;
  if inserted=1 then
    if (select coalesce(sum(staged_bytes),0) from public.archive_restore_jobs where owner_id=u)+bytes>167772160
      then raise exception 'Archive staging limit exceeded' using errcode='54000'; end if;
    update public.archive_restore_jobs set staged_bytes=staged_bytes+bytes,last_accessed=now()
      where owner_id=u and id=p_id;
  end if;
  if not exists(select 1 from poker_private.archive_chunks
      where owner_id=u and job_id=p_id and part=p_part and payload=p_payload) then raise check_violation; end if;
end
$$;

create function public.archive_ready(p_id uuid,p_fingerprint text,p_count integer,p_summary jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); j public.archive_restore_jobs;
begin
  select * into j from public.archive_restore_jobs where owner_id=u and id=p_id for update;
  if not found or j.state<>'uploaded' or j.fingerprint is not null and j.fingerprint<>p_fingerprint then
    raise insufficient_privilege; end if;
  if p_fingerprint is null or p_count not between 0 and 4096 or octet_length(p_summary::text)>16384 or
    (select count(*) from poker_private.archive_chunks where owner_id=u and job_id=p_id)<>p_count or
    exists(select 1 from poker_private.archive_chunks where owner_id=u and job_id=p_id and part>=p_count) then
      raise check_violation;
  end if;
  update public.archive_restore_jobs set state='preview',fingerprint=p_fingerprint,chunk_count=p_count,
    summary=p_summary,last_accessed=now() where owner_id=u and id=p_id;
end
$$;

create function public.archive_step(p_id uuid,p_expected integer)
returns public.archive_restore_jobs language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); j public.archive_restore_jobs; payload jsonb; item jsonb; totals jsonb; outcome text;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text||'/archives',0));
  select * into j from public.archive_restore_jobs where owner_id=u and id=p_id for update;
  if not found or j.state not in ('preview','restoring','complete') then raise insufficient_privilege; end if;
  if j.state='complete' or j.next_chunk<>p_expected then return j; end if;
  totals:=j.results;
  if j.next_chunk<j.chunk_count then
    select c.payload into strict payload from poker_private.archive_chunks c
      where c.owner_id=u and job_id=p_id and part=j.next_chunk;
    for item in select value from jsonb_array_elements(payload) loop
      begin
        outcome:=poker_private.archive_group(p_id,item);
      exception
        when no_data_found or foreign_key_violation then outcome:='missing';
        when unique_violation then outcome:='conflict';
        when check_violation or invalid_text_representation or numeric_value_out_of_range or not_null_violation
          or datetime_field_overflow or invalid_datetime_format then outcome:='invalid';
      end;
      totals:=jsonb_set(totals,array[outcome],to_jsonb((totals->>outcome)::integer+1));
      if outcome in ('invalid','missing','conflict') and jsonb_array_length(totals->'issues')<100 then
        totals:=jsonb_set(totals,array['issues'],totals->'issues'||jsonb_build_array(jsonb_build_object(
          'category',item->>'kind','id',item->'row'->>'id','result',outcome)));
      end if;
    end loop;
    delete from poker_private.archive_chunks where owner_id=u and job_id=p_id and part=j.next_chunk;
    j.next_chunk:=j.next_chunk+1;
  end if;
  if j.next_chunk=j.chunk_count then
    delete from poker_private.archive_links where owner_id=u and job_id=p_id;
  end if;
  update public.archive_restore_jobs set
    next_chunk=j.next_chunk,state=case when j.next_chunk=j.chunk_count then 'complete' else 'restoring' end,
    results=totals,staged_bytes=greatest(0,staged_bytes-coalesce(octet_length(payload::text),0)),last_accessed=now() where owner_id=u and id=p_id returning * into j;
  return j;
end
$$;

revoke all on function public.archive_snapshot(boolean),public.archive_start(integer),public.archive_stage(uuid,text,integer,jsonb),
  public.archive_ready(uuid,text,integer,jsonb),public.archive_step(uuid,integer) from public,anon,authenticated;
grant execute on function public.archive_snapshot(boolean),public.archive_start(integer),public.archive_stage(uuid,text,integer,jsonb),
  public.archive_ready(uuid,text,integer,jsonb),public.archive_step(uuid,integer) to authenticated;

-- Owners can supply verified original bytes later for a metadata-only restored artifact.
create function public.archive_attach_original(p_hash text,p_bytes text)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); data bytea;
begin
  if u is null then raise insufficient_privilege; end if;
  if p_bytes is null or p_bytes !~ '^[a-f0-9]+$' or length(p_bytes) not between 2 and 2097152 or length(p_bytes)%2<>0 then
    raise check_violation; end if;
  data:=decode(p_bytes,'hex');
  if encode(sha256(data),'hex') is distinct from p_hash then raise check_violation; end if;
  update public.source_artifacts set original_bytes=data,archive_metadata_only=false
    where owner_id=u and content_sha256=p_hash and archive_metadata_only;
end
$$;

create function public.archive_hand_csv()
returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(to_jsonb(x) order by x.occurred_at desc nulls last,x.id),'[]')
from (select id,native_hand_id,occurred_at,mode,status,currency,minor_scale,tournament_id,small,big,net,net_kind
  from public.hand_library where owner_id=(select auth.uid()) limit 250001) x
$$;
revoke all on function public.archive_attach_original(text,text),public.archive_hand_csv() from public,anon,authenticated;
grant execute on function public.archive_attach_original(text,text),public.archive_hand_csv() to authenticated;
