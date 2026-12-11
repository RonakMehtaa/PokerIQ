"use client";
import { LogOut } from "lucide-react";
import { bindOwner, visibleOwner } from "@/application/poker/offline/vault";

export function DraftSignOut({
  className,
  owner,
}: {
  className: string;
  owner: string;
}) {
  return (
    <button
      className={className}
      type="submit"
      onClick={(event) => {
        let localDrafts: string[] = [];
        try {
          localDrafts = Object.keys(localStorage).filter(
            (key) =>
              key.startsWith("pokeriq:live:v1:" + owner + ":") ||
              key.startsWith("pokeriq:builder:v1:" + owner + ":"),
          );
        } catch {
          /* Sign-out works with storage blocked. */
        }
        const message = localDrafts.length
          ? "Signing out will remove unfinished online drafts from this device. Cancel to resume and save them first. The encrypted offline queue will be kept and locked."
          : visibleOwner() === owner
            ? "Sign out and lock the offline vault? Sign in to the same account to synchronize its encrypted drafts."
            : null;
        if (message && !window.confirm(message)) {
          event.preventDefault();
          return;
        }
        try {
          for (const key of localDrafts) localStorage.removeItem(key);
        } catch {
          /* Account-scoped editors still require a verified sign-in. */
        }
        bindOwner(null);
      }}
    >
      <LogOut size={15} aria-hidden="true" /> Sign out
    </button>
  );
}
