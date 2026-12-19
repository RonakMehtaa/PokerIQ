type SourceIdentity = {
  namespace: string;
  source_key: string;
  alias: string | null;
};

export function hasPokerCraftPlayerId(identity: SourceIdentity) {
  const alias = identity.alias?.trim();
  return (
    identity.namespace === "pokercraft" &&
    /^[0-9a-fA-F]{6,8}$/.test(identity.source_key) &&
    (!alias || alias === identity.source_key)
  );
}

export function playerLabel(identity: SourceIdentity) {
  return hasPokerCraftPlayerId(identity)
    ? `Player ID ${identity.source_key}`
    : identity.alias?.trim() || identity.source_key;
}
