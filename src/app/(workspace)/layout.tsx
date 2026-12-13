import Link from "next/link";
import { getAuthConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";
import type { ReactNode } from "react";
import { requireIdentity } from "@/application/auth/session";
import { AccountMenu } from "@/components/auth/account-menu";
import { WorkspaceShell } from "@/components/workspace/shell";
import { OfflineAccountBoundary } from "@/components/pwa/account-boundary";
import { publicEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const identity = await requireIdentity();
  const config = getAuthConfig();
  const operation = config
    ? await (
        await createSupabaseServerClient(config)
      )
        .from("poker_data_operations")
        .select("phase")
        .neq("phase", "complete")
        .maybeSingle()
    : null;
  return (
    <WorkspaceShell
      appName={publicEnv.appName}
      accountMenu={<AccountMenu email={identity.email} owner={identity.id} />}
    >
      <OfflineAccountBoundary owner={identity.id} />
      {operation?.data && (
        <p
          role="status"
          className="mb-4 rounded border border-border p-3 text-sm"
        >
          Poker data cleanup is in progress. Reports are temporarily
          unavailable.{" "}
          <Link href="/settings" className="underline">
            Resume in Settings
          </Link>
        </p>
      )}
      {children}
    </WorkspaceShell>
  );
}
