import type { Metadata } from "next";
import Link from "next/link";
import { requireIdentity } from "@/application/auth/session";
import { buttonVariants } from "@/components/ui/button";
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
      <DataManagement />
    </>
  );
}
