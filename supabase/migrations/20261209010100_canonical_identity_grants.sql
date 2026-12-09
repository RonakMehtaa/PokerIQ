-- A label may be corrected without changing the meaning of historical references.
revoke update (namespace, source_key) on public.player_identities from authenticated;
revoke update (namespace, native_id) on public.tournaments from authenticated;
revoke update (namespace, identifier_kind, identifier, player_id) on public.player_source_identifiers from authenticated;
