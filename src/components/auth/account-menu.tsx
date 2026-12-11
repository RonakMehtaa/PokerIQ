import Link from "next/link";
import { ChevronDown, CircleUserRound, Settings } from "lucide-react";
import { DraftSignOut } from "./draft-sign-out";
import { signOut } from "@/application/auth/actions";

const item =
  "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-accent";

export function AccountMenu({
  email,
  owner,
}: {
  email: string | null;
  owner: string;
}) {
  return (
    <details className="relative shrink-0">
      <summary
        aria-label="Account menu"
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border border-border bg-card px-2 text-sm hover:bg-accent [&::-webkit-details-marker]:hidden"
      >
        <CircleUserRound size={16} aria-hidden="true" />
        <span className="hidden max-w-36 truncate sm:inline" aria-hidden="true">
          {email ?? "Account"}
        </span>
        <ChevronDown size={13} aria-hidden="true" />
      </summary>
      <div className="absolute right-0 top-full z-30 mt-2 w-56 rounded-lg border border-border bg-popover p-1.5 shadow-lg">
        <p
          className="truncate border-b border-border px-2.5 py-2 text-xs text-muted-foreground"
          title={email ?? undefined}
        >
          {email ?? "Signed in"}
        </p>
        <Link href="/settings" className={item}>
          <Settings size={15} aria-hidden="true" /> Account settings
        </Link>
        <form action={signOut}>
          <DraftSignOut className={item} owner={owner} />
        </form>
      </div>
    </details>
  );
}
