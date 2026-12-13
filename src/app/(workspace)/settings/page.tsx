import { cookies } from "next/headers";
import {
  reportZone,
  reportZoneCookie,
} from "@/application/poker/finance/filters";
import { saveReportZone } from "@/application/poker/finance/preferences";
import type { Metadata } from "next";
import Link from "next/link";
import { requireIdentity } from "@/application/auth/session";
import { buttonVariants } from "@/components/ui/button";
import { PokerDataManagement } from "@/components/archive/poker-data-management";
import { DataManagement } from "@/components/archive/data-management";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const identity = await requireIdentity();
  const { status } = await searchParams;
  const timezone = reportZone((await cookies()).get(reportZoneCookie)?.value);
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
      {status === "signout-error" && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Sign out did not complete. Please try again.
        </p>
      )}
      <Card className="mt-5 max-w-lg p-5" aria-labelledby="account-settings">
        <h2 id="account-settings" className="text-sm font-semibold">
          Account settings
        </h2>
        <dl className="mt-4 grid gap-1 text-sm">
          <dt className="text-muted-foreground">Email address</dt>
          <dd className="break-all">{identity.email ?? "Unavailable"}</dd>
        </dl>
        <Link
          href="/forgot-password"
          className={buttonVariants("outline", "mt-4")}
        >
          Request a password reset
        </Link>
      </Card>
      <Card className="mt-5 max-w-lg space-y-2 p-5">
        <h2 className="text-sm font-semibold">Reporting timezone</h2>
        <p className="text-xs text-muted-foreground">
          Calendar dates and reporting presets use this device’s selected
          timezone.
        </p>
        <form
          action={saveReportZone}
          className="flex flex-wrap items-end gap-2"
        >
          <label className="grid gap-1 text-sm">
            Timezone
            <input
              name="zone"
              maxLength={64}
              defaultValue={timezone}
              placeholder="America/Toronto"
              className="min-h-10 rounded border border-border bg-background px-2"
            />
          </label>
          <button className={buttonVariants("outline", "min-h-10")}>
            Save timezone
          </button>
        </form>
      </Card>
      <PokerDataManagement />
      <DataManagement />
    </>
  );
}
