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
  return (
    <WorkspaceShell
      appName={publicEnv.appName}
      accountMenu={<AccountMenu email={identity.email} owner={identity.id} />}
    >
      <OfflineAccountBoundary owner={identity.id} />
      {children}
    </WorkspaceShell>
  );
}
