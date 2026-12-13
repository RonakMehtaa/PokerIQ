-- Cascades may visit seats and events before dependent pot and card rows.
-- Defer the intra-graph checks until the complete hand transaction commits.
alter table public.hand_revisions alter constraint hand_revisions_owner_id_hand_id_previous_revision_id_previ_fkey deferrable initially immediate;
alter table public.hand_events alter constraint hand_events_owner_id_revision_id_seat_index_fkey deferrable initially immediate;
alter table public.observed_cards alter constraint observed_cards_owner_id_revision_id_seat_index_fkey deferrable initially immediate;
alter table public.observed_cards alter constraint observed_cards_owner_id_revision_id_first_observed_sequenc_fkey deferrable initially immediate;
alter table public.pot_awards alter constraint pot_awards_owner_id_revision_id_seat_index_fkey deferrable initially immediate;
alter table public.pot_eligibility alter constraint pot_eligibility_owner_id_revision_id_seat_index_fkey deferrable initially immediate;

create function poker_private.defer_deleted_hand_edges()
returns trigger language plpgsql set search_path='' as $$
begin
  set constraints public.hand_revisions_owner_id_hand_id_previous_revision_id_previ_fkey,
    public.hand_events_owner_id_revision_id_seat_index_fkey,
    public.observed_cards_owner_id_revision_id_seat_index_fkey,
    public.observed_cards_owner_id_revision_id_first_observed_sequenc_fkey,
    public.pot_awards_owner_id_revision_id_seat_index_fkey,
    public.pot_eligibility_owner_id_revision_id_seat_index_fkey deferred;
  return null;
end;
$$;
create trigger defer_deleted_hand_edges before delete on public.hands for each statement
  execute function poker_private.defer_deleted_hand_edges();
