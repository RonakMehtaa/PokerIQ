create type public.poker_mode as enum ('cash', 'tournament');
create type public.poker_hand_status as enum ('complete', 'partial', 'incomplete');
create type public.poker_street as enum ('preflop', 'flop', 'turn', 'river', 'showdown', 'settlement');
create type public.poker_event_kind as enum ('post', 'check', 'fold', 'call', 'bet', 'raise', 'all_in', 'return', 'deal', 'show', 'muck');
create type public.poker_forced_bet as enum ('small_blind', 'big_blind', 'ante', 'straddle', 'dead_blind', 'other');
create type public.poker_card_visibility as enum ('known', 'unknown', 'withheld');

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  namespace text not null check (length(trim(namespace)) > 0),
  idempotency_key text not null check (length(trim(idempotency_key)) > 0),
  requested_parser_version text,
  checkpoint text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'complete', 'failed')),
  created_at timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, namespace, idempotency_key)
);

create table public.source_artifacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  import_batch_id uuid,
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  original_bytes bytea not null check (octet_length(original_bytes) between 1 and 1048576),
  file_name text,
  declared_format text,
  provenance_attestation text,
  created_at timestamptz not null default now(),
  check (content_sha256 = encode(sha256(original_bytes), 'hex')),
  unique (owner_id, id),
  unique (owner_id, content_sha256),
  foreign key (owner_id, import_batch_id) references public.import_batches(owner_id, id)
);

create table public.player_identities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  namespace text not null check (length(trim(namespace)) > 0),
  source_key text not null check (length(trim(source_key)) > 0),
  alias text,
  unique (owner_id, id),
  unique (owner_id, namespace, id),
  unique (owner_id, namespace, source_key)
);

create table public.player_source_identifiers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  namespace text not null,
  player_id uuid not null,
  identifier_kind text not null check (length(trim(identifier_kind)) > 0),
  identifier text not null check (length(trim(identifier)) > 0),
  unique (owner_id, namespace, identifier_kind, identifier),
  foreign key (owner_id, namespace, player_id) references public.player_identities(owner_id, namespace, id) on delete cascade
);

create table public.hero_mappings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  namespace text not null,
  player_id uuid not null,
  unique (owner_id, namespace, player_id),
  foreign key (owner_id, namespace, player_id) references public.player_identities(owner_id, namespace, id) on delete cascade
);

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  namespace text not null check (length(trim(namespace)) > 0),
  native_id text check (length(trim(native_id)) > 0),
  label text,
  started_at timestamptz,
  source_timezone text,
  source_offset_minutes smallint check (source_offset_minutes between -840 and 840),
  unique (owner_id, id),
  unique (owner_id, namespace, id),
  unique (owner_id, namespace, native_id)
);

create table public.tournament_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  tournament_id uuid not null,
  player_id uuid not null,
  entry_number integer not null check (entry_number > 0),
  finish integer check (finish > 0),
  paid_finish boolean,
  currency text check (currency ~ '^[A-Z]{3}$'),
  minor_scale smallint check (minor_scale between 0 and 6),
  buy_in bigint check (buy_in >= 0),
  fees bigint check (fees >= 0),
  payouts bigint check (payouts >= 0),
  refunds bigint check (refunds >= 0),
  bounties bigint check (bounties >= 0),
  check ((currency is null) = (minor_scale is null)),
  check (currency is not null or num_nonnulls(buy_in, fees, payouts, refunds, bounties) = 0),
  unique (owner_id, id),
  unique (owner_id, tournament_id, player_id, entry_number),
  foreign key (owner_id, tournament_id) references public.tournaments(owner_id, id) on delete cascade,
  foreign key (owner_id, player_id) references public.player_identities(owner_id, id)
);

create table public.hands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  namespace text not null check (length(trim(namespace)) > 0),
  native_hand_id text check (length(trim(native_hand_id)) > 0),
  idempotency_key text not null check (length(trim(idempotency_key)) > 0),
  mode public.poker_mode not null,
  active_revision_id uuid,
  active_revision_sealed boolean generated always as (true) stored,
  unique (owner_id, id),
  unique (owner_id, id, namespace, mode),
  unique (owner_id, namespace, idempotency_key)
);
create unique index hands_native_identity on public.hands (owner_id, namespace, native_hand_id)
where native_hand_id is not null;

create table public.source_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  artifact_id uuid not null,
  hand_id uuid,
  record_key text not null check (length(trim(record_key)) > 0),
  record_sha256 text not null check (record_sha256 ~ '^[0-9a-f]{64}$'),
  byte_from integer,
  byte_to integer,
  document_pointer text,
  parser text not null,
  parser_version text not null,
  status text not null check (status in ('accepted', 'partial', 'duplicate', 'conflict', 'rejected', 'unsupported')),
  check ((byte_from is null and byte_to is null) or
    (byte_from is not null and byte_to is not null and byte_from >= 0 and byte_to > byte_from)),
  unique (owner_id, id),
  unique (owner_id, artifact_id, record_key),
  foreign key (owner_id, artifact_id) references public.source_artifacts(owner_id, id) on delete cascade,
  foreign key (owner_id, hand_id) references public.hands(owner_id, id) on delete set null (hand_id)
);

create table public.hand_revisions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  hand_id uuid not null,
  namespace text not null,
  mode public.poker_mode not null,
  revision_no integer not null check (revision_no > 0),
  previous_revision_id uuid,
  previous_revision_no integer generated always as (revision_no - 1) stored,
  sealed boolean not null default false,
  status public.poker_hand_status not null,
  source_record_id uuid,
  origin text not null check (origin in ('import', 'manual')),
  occurred_at timestamptz,
  source_timezone text,
  source_offset_minutes smallint check (source_offset_minutes between -840 and 840),
  capacity smallint not null check (capacity between 2 and 10),
  button_seat smallint check (button_seat between 1 and capacity),
  hero_seat smallint check (hero_seat between 1 and capacity),
  small_blind bigint check (small_blind >= 0),
  big_blind bigint check (big_blind >= 0),
  ante bigint check (ante >= 0),
  forced_bet_rules jsonb not null default '{}' check (jsonb_typeof(forced_bet_rules) = 'object'),
  runout_count integer check (runout_count > 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  minor_scale smallint check (minor_scale between 0 and 6),
  tournament_id uuid,
  created_at timestamptz not null default now(),
  check ((revision_no = 1) = (previous_revision_id is null)),
  check (origin <> 'import' or source_record_id is not null),
  check (
    (mode = 'cash' and currency is not null and minor_scale is not null and tournament_id is null) or
    (mode = 'tournament' and currency is null and minor_scale is null and tournament_id is not null)
  ),
  unique (owner_id, id),
  unique (owner_id, id, capacity),
  unique (owner_id, hand_id, revision_no),
  unique (owner_id, hand_id, id, revision_no),
  unique (owner_id, hand_id, id, sealed),
  foreign key (owner_id, hand_id, namespace, mode) references public.hands(owner_id, id, namespace, mode) on delete cascade,
  foreign key (owner_id, hand_id, previous_revision_id, previous_revision_no)
    references public.hand_revisions(owner_id, hand_id, id, revision_no),
  foreign key (owner_id, source_record_id) references public.source_records(owner_id, id),
  foreign key (owner_id, namespace, tournament_id) references public.tournaments(owner_id, namespace, id)
);

alter table public.hands add constraint hands_active_revision_fk
foreign key (owner_id, id, active_revision_id, active_revision_sealed)
references public.hand_revisions(owner_id, hand_id, id, sealed)
deferrable initially immediate;

create table public.hand_seats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  capacity smallint not null,
  seat_index smallint not null check (seat_index between 1 and capacity),
  player_id uuid,
  position text check (position in ('BTN','SB','BB','BTN_SB','UTG','UTG+1','UTG+2','MP','LJ','HJ','CO')),
  position_version text,
  dealt_in boolean,
  starting_stack bigint check (starting_stack >= 0),
  ending_stack bigint check (ending_stack >= 0),
  unique (owner_id, revision_id, seat_index),
  unique (owner_id, revision_id, seat_index, player_id),
  foreign key (owner_id, revision_id, capacity) references public.hand_revisions(owner_id, id, capacity) on delete cascade,
  foreign key (owner_id, player_id) references public.player_identities(owner_id, id)
);

alter table public.hand_revisions add constraint revision_hero_seat_fk
foreign key (owner_id, id, hero_seat) references public.hand_seats(owner_id, revision_id, seat_index)
deferrable initially deferred;

create table public.hand_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  sequence integer not null check (sequence >= 0),
  street public.poker_street not null,
  kind public.poker_event_kind not null,
  seat_index smallint,
  forced_bet public.poker_forced_bet,
  contributed bigint check (contributed >= 0),
  raise_to bigint check (raise_to >= 0),
  all_in boolean,
  returned bigint check (returned >= 0),
  runout integer check (runout >= 0),
  source_record_id uuid,
  byte_from integer,
  byte_to integer,
  check ((kind = 'deal') = (runout is not null)),
  check ((kind <> 'deal') = (seat_index is not null)),
  check ((kind = 'post') = (forced_bet is not null)),
  check (kind <> 'all_in' or all_in is distinct from false),
  check (contributed is null or kind in ('post','call','bet','raise','all_in')),
  check (raise_to is null or kind in ('raise','all_in')),
  check (all_in is null or kind in ('post','call','bet','raise','all_in')),
  check (returned is null or kind = 'return'),
  check ((byte_from is null and byte_to is null) or
    (source_record_id is not null and byte_from is not null and byte_to is not null and byte_from >= 0 and byte_to > byte_from)),
  unique (owner_id, revision_id, sequence),
  foreign key (owner_id, revision_id) references public.hand_revisions(owner_id, id) on delete cascade,
  foreign key (owner_id, revision_id, seat_index) references public.hand_seats(owner_id, revision_id, seat_index),
  foreign key (owner_id, source_record_id) references public.source_records(owner_id, id)
);

create table public.observed_cards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  seat_index smallint,
  runout integer check (runout >= 0),
  slot smallint not null,
  card text check (card ~ '^[2-9TJQKA][cdhs]$'),
  visibility public.poker_card_visibility not null,
  first_observed_sequence integer,
  source_record_id uuid,
  byte_from integer,
  byte_to integer,
  check ((visibility = 'known') = (card is not null)),
  check ((seat_index is not null and runout is null and slot between 1 and 2) or
         (seat_index is null and runout is not null and slot between 1 and 5)),
  check ((byte_from is null and byte_to is null) or
    (source_record_id is not null and byte_from is not null and byte_to is not null and byte_from >= 0 and byte_to > byte_from)),
  unique nulls not distinct (owner_id, revision_id, seat_index, runout, slot),
  foreign key (owner_id, revision_id) references public.hand_revisions(owner_id, id) on delete cascade,
  foreign key (owner_id, revision_id, seat_index) references public.hand_seats(owner_id, revision_id, seat_index),
  foreign key (owner_id, revision_id, first_observed_sequence) references public.hand_events(owner_id, revision_id, sequence),
  foreign key (owner_id, source_record_id) references public.source_records(owner_id, id)
);

create table public.pots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  pot_index integer not null check (pot_index >= 0),
  gross bigint check (gross >= 0),
  rake bigint check (rake >= 0),
  fees bigint check (fees >= 0),
  eligibility_known boolean not null default false,
  attribution text not null default 'observed' check (attribution in ('observed','asserted','derived')),
  derivation_version text,
  check (attribution <> 'derived' or derivation_version is not null),
  unique (owner_id, revision_id, id),
  unique (owner_id, revision_id, pot_index),
  foreign key (owner_id, revision_id) references public.hand_revisions(owner_id, id) on delete cascade
);

create table public.pot_eligibility (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  pot_id uuid not null,
  seat_index smallint not null,
  unique (owner_id, revision_id, pot_id, seat_index),
  foreign key (owner_id, revision_id, pot_id) references public.pots(owner_id, revision_id, id) on delete cascade,
  foreign key (owner_id, revision_id, seat_index) references public.hand_seats(owner_id, revision_id, seat_index)
);

create table public.pot_awards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  pot_id uuid not null,
  seat_index smallint not null,
  runout integer not null check (runout >= 0),
  amount bigint check (amount >= 0),
  unique (owner_id, revision_id, pot_id, seat_index, runout),
  foreign key (owner_id, revision_id, pot_id) references public.pots(owner_id, revision_id, id) on delete cascade,
  foreign key (owner_id, revision_id, seat_index) references public.hand_seats(owner_id, revision_id, seat_index)
);

create table public.import_diagnostics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  import_batch_id uuid,
  source_record_id uuid,
  revision_id uuid,
  severity text not null check (severity in ('warning', 'error')),
  code text not null,
  path text,
  message text not null,
  check (num_nonnulls(import_batch_id, source_record_id, revision_id) > 0),
  foreign key (owner_id, import_batch_id) references public.import_batches(owner_id, id) on delete cascade,
  foreign key (owner_id, source_record_id) references public.source_records(owner_id, id) on delete cascade,
  foreign key (owner_id, revision_id) references public.hand_revisions(owner_id, id) on delete cascade
);

alter table public.tournament_entries add column source_record_id uuid,
add foreign key (owner_id, source_record_id) references public.source_records(owner_id, id);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  namespace text not null,
  mode public.poker_mode not null,
  hero_player_id uuid not null,
  label text,
  started_at timestamptz,
  ended_at timestamptz,
  timezone text,
  currency text check (currency ~ '^[A-Z]{3}$'),
  minor_scale smallint check (minor_scale between 0 and 6),
  tournament_id uuid,
  grouping_version text,
  check (ended_at >= started_at),
  check (
    (mode = 'cash' and currency is not null and minor_scale is not null and tournament_id is null) or
    (mode = 'tournament' and currency is null and minor_scale is null and tournament_id is not null)
  ),
  unique (owner_id, id, hero_player_id, namespace, mode),
  foreign key (owner_id, namespace, hero_player_id) references public.hero_mappings(owner_id, namespace, player_id),
  foreign key (owner_id, namespace, tournament_id) references public.tournaments(owner_id, namespace, id)
);

create table public.session_hand_memberships (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  session_id uuid not null,
  hand_id uuid not null,
  hero_player_id uuid not null,
  namespace text not null,
  mode public.poker_mode not null,
  manual_override boolean not null default false,
  unique (owner_id, hero_player_id, hand_id),
  foreign key (owner_id, hand_id, namespace, mode) references public.hands(owner_id, id, namespace, mode) on delete cascade,
  foreign key (owner_id, session_id, hero_player_id, namespace, mode)
    references public.sessions(owner_id, id, hero_player_id, namespace, mode) on delete cascade
);

create table public.calculation_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  calculation_key text not null,
  version text not null,
  metadata jsonb not null default '{}' check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  unique (owner_id, id),
  unique (owner_id, calculation_key, version)
);

create table public.metric_evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  seat_index smallint not null,
  player_id uuid not null,
  calculation_version_id uuid not null,
  metric_key text not null,
  opportunity_key text not null,
  event_sequence integer,
  eligibility text not null check (eligibility in ('eligible','ineligible','unknown')),
  outcome boolean,
  exclusion_reason text,
  exact_amount bigint,
  check (outcome is null or eligibility = 'eligible'),
  unique (owner_id, revision_id, seat_index, metric_key, calculation_version_id, opportunity_key),
  foreign key (owner_id, revision_id, seat_index, player_id) references public.hand_seats(owner_id, revision_id, seat_index, player_id) on delete cascade,
  foreign key (owner_id, revision_id, event_sequence) references public.hand_events(owner_id, revision_id, sequence) on delete cascade,
  foreign key (owner_id, calculation_version_id) references public.calculation_versions(owner_id, id)
);

create table public.user_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  player_id uuid,
  hand_id uuid,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now(),
  check (num_nonnulls(player_id, hand_id) > 0),
  foreign key (owner_id, player_id) references public.player_identities(owner_id, id) on delete cascade,
  foreign key (owner_id, hand_id) references public.hands(owner_id, id) on delete cascade
);

create table public.generated_note_evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  revision_id uuid not null,
  seat_index smallint not null,
  calculation_version_id uuid not null,
  rule_key text not null,
  evidence_key text not null,
  event_sequence integer,
  evidence jsonb not null check (jsonb_typeof(evidence) = 'object'),
  unique (owner_id, revision_id, seat_index, calculation_version_id, rule_key, evidence_key),
  foreign key (owner_id, revision_id, seat_index) references public.hand_seats(owner_id, revision_id, seat_index) on delete cascade,
  foreign key (owner_id, revision_id, event_sequence) references public.hand_events(owner_id, revision_id, sequence) on delete cascade,
  foreign key (owner_id, calculation_version_id) references public.calculation_versions(owner_id, id)
);

create table public.saved_report_definitions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  definition_version integer not null check (definition_version > 0),
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  created_at timestamptz not null default now()
);

create index revisions_by_date on public.hand_revisions (owner_id, occurred_at desc, hand_id);
create index revisions_by_tournament on public.hand_revisions (owner_id, tournament_id, occurred_at desc) where tournament_id is not null;
create index hand_seats_by_player on public.hand_seats (owner_id, player_id, revision_id, seat_index);
create index memberships_by_session on public.session_hand_memberships (owner_id, session_id, hand_id);
create index metric_evidence_lookup on public.metric_evidence (owner_id, player_id, metric_key, calculation_version_id, revision_id, seat_index);
create index source_records_by_fingerprint on public.source_records (owner_id, record_sha256);
create index source_records_by_hand on public.source_records (owner_id, hand_id) where hand_id is not null;
create index import_diagnostics_by_record on public.import_diagnostics (owner_id, source_record_id);

create schema if not exists poker_private;
revoke all on schema poker_private from public, anon, authenticated;

create function poker_private.guard_revision()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.sealed then
      raise exception 'Create a draft revision before sealing it' using errcode = '23514';
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if exists (select 1 from public.hands where owner_id = old.owner_id and id = old.hand_id) then
      raise exception 'Revision history can only be deleted with its hand' using errcode = '23514';
    end if;
    return old;
  end if;

  if old.sealed or not new.sealed or
    (to_jsonb(new) - 'sealed' - 'previous_revision_no') is distinct from
    (to_jsonb(old) - 'sealed' - 'previous_revision_no') then
    raise exception 'A revision may only be sealed once; corrections require a new revision' using errcode = '23514';
  end if;
  if new.previous_revision_id is not null and not exists (
    select 1 from public.hand_revisions
    where owner_id = new.owner_id and id = new.previous_revision_id and sealed
  ) then
    raise exception 'The preceding revision must be sealed first' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger guard_hand_revision
before insert or update or delete on public.hand_revisions
for each row execute function poker_private.guard_revision();

create function poker_private.guard_revision_evidence()
returns trigger language plpgsql set search_path = ''
as $$
declare
  evidence_owner uuid;
  evidence_revision uuid;
  revision_sealed boolean;
begin
  if tg_op = 'UPDATE' and (new.owner_id, new.revision_id, new.id) is distinct from (old.owner_id, old.revision_id, old.id) then
    raise exception 'Evidence cannot change revision' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    evidence_owner := old.owner_id;
    evidence_revision := old.revision_id;
  else
    evidence_owner := new.owner_id;
    evidence_revision := new.revision_id;
  end if;

  -- FOR SHARE conflicts with sealing, so an in-flight edit cannot pass a concurrent seal.
  select sealed into revision_sealed from public.hand_revisions
  where owner_id = evidence_owner and id = evidence_revision for share;

  if revision_sealed then
    raise exception 'Evidence on a sealed revision is immutable' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- Direct client inserts never have a grant for owner_id. Each default comes
-- from Auth, and policies also check ownership for every operation.
do $$
declare
  relation_name text;
  insert_columns text;
  update_columns text;
  exact_columns text;
begin
  foreach relation_name in array array[
    'import_batches', 'source_artifacts', 'source_records', 'import_diagnostics',
    'player_identities', 'player_source_identifiers', 'hero_mappings',
    'tournaments', 'tournament_entries', 'hands', 'hand_revisions', 'hand_seats',
    'hand_events', 'observed_cards', 'pots', 'pot_eligibility', 'pot_awards',
    'sessions', 'session_hand_memberships', 'calculation_versions', 'metric_evidence',
    'user_notes', 'generated_note_evidence', 'saved_report_definitions'
  ] loop
    execute format('alter table public.%I enable row level security', relation_name);
    execute format('revoke all on public.%I from public, anon, authenticated', relation_name);
    execute format('grant select, delete on public.%I to authenticated', relation_name);
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position),
      string_agg(quote_ident(column_name), ', ' order by ordinal_position) filter (where column_name <> 'id')
    into insert_columns, update_columns
    from information_schema.columns
    where table_schema = 'public' and table_name = relation_name and column_name <> 'owner_id' and is_generated = 'NEVER';

    execute format('grant insert (%s) on public.%I to authenticated', insert_columns, relation_name);
    -- Source bytes, record locations, stable identities and version metadata
    -- stay fixed; a source record can acquire a resolution after ingestion.
    case relation_name
      when 'source_artifacts' then update_columns := null;
      when 'source_records' then update_columns := 'hand_id, status';
      when 'hands' then update_columns := 'active_revision_id';
      when 'hand_revisions' then update_columns := 'sealed';
      when 'calculation_versions' then update_columns := null;
      else null;
    end case;
    if update_columns is not null then
      execute format('grant update (%s) on public.%I to authenticated', update_columns, relation_name);
    end if;
    execute format('create policy owner_select on public.%I for select to authenticated using ((select auth.uid()) = owner_id)', relation_name);
    execute format('create policy owner_insert on public.%I for insert to authenticated with check ((select auth.uid()) = owner_id)', relation_name);
    execute format('create policy owner_update on public.%I for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id)', relation_name);
    execute format('create policy owner_delete on public.%I for delete to authenticated using ((select auth.uid()) = owner_id)', relation_name);
  end loop;

  foreach relation_name in array array['hand_seats', 'hand_events', 'observed_cards', 'pots', 'pot_eligibility', 'pot_awards'] loop
    execute format(
      'create trigger guard_revision_evidence before insert or update or delete on public.%I for each row execute function poker_private.guard_revision_evidence()',
      relation_name
    );
  end loop;

  -- PostgREST emits bigint as JSON numbers by default. Use invoker views for
  -- lossless reads; authenticated ownership and base-table grants still apply.
  foreach relation_name in array array['hand_revisions', 'hand_seats', 'hand_events', 'pots', 'pot_awards', 'tournament_entries', 'metric_evidence'] loop
    select string_agg(
      case when data_type = 'bigint' then format('%1$I::text as %1$I', column_name) else quote_ident(column_name) end,
      ', ' order by ordinal_position
    ) into exact_columns
    from information_schema.columns where table_schema = 'public' and table_name = relation_name;
    execute format('create view public.%I with (security_invoker = true) as select %s from public.%I',
      relation_name || '_exact', exact_columns, relation_name);
    execute format('revoke all on public.%I from public, anon, authenticated', relation_name || '_exact');
    execute format('grant select on public.%I to authenticated', relation_name || '_exact');
  end loop;
end;
$$;
