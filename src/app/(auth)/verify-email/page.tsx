import type { Metadata } from "next";
import Link from "next/link";
import { AuthPage, authLinkClass } from "@/components/auth/auth-page";
import { getAuthConfig } from "@/data/supabase/config";

export const metadata: Metadata = { title: "Verify your email" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const invalid = (await searchParams).status === "invalid";
  return (
    <AuthPage
      title={invalid ? "This link could not be verified" : "Check your email"}
      description={
        invalid
          ? "The link may be expired, already used, or opened in a different browser. Request a new link and open it in the browser you used to start."
          : "Open the verification link in the browser where you registered to finish setting up your account."
      }
      footer={
        <>
          <Link href="/login" className={authLinkClass}>
            Back to sign in
          </Link>
          {invalid && (
            <Link href="/forgot-password" className={authLinkClass}>
              Request password reset
            </Link>
          )}
          {invalid && getAuthConfig()?.allowRegistration && (
            <Link href="/register" className={authLinkClass}>
              Try registration again
            </Link>
          )}
        </>
      }
    />
  );
}
