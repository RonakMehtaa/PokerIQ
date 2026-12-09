create view public.live_recent_hands with(security_invoker=true) as
select o.session_id,o.hand_id,o.revision_id,o.observation,o.created_at
from public.live_hand_observations o join public.hands h
  on h.owner_id=o.owner_id and h.id=o.hand_id and h.active_revision_id=o.revision_id;
revoke all on public.live_recent_hands from public,anon,authenticated;
grant select on public.live_recent_hands to authenticated;
