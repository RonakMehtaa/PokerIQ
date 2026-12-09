"use client";
import { LogOut } from "lucide-react";

export function DraftSignOut({ className }: { className: string }) {
  return (
    <button
      className={className}
      type="submit"
      onClick={() => {
        try {
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const key = localStorage.key(i);
            if (
              key?.startsWith("pokeriq:live:v1:") ||
              key?.startsWith("pokeriq:builder:v1:")
            )
              localStorage.removeItem(key);
          }
        } catch {
          /* Sign-out must still work when browser storage is restricted. */
        }
      }}
    >
      <LogOut size={15} aria-hidden="true" /> Sign out
    </button>
  );
}
