import type { Metadata } from "next";
import Link from "next/link";
import { login } from "@/application/auth/actions";
import { safeWorkspacePath } from "@/application/auth/destinations";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage, authLinkClass } from "@/components/auth/auth-page";
import { getAuthConfig } from "@/data/supabase/config";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; status?: string }>;
}) {
  const { next, status } = await searchParams;
  const config = getAuthConfig();

  return (
    <AuthPage
      title="Sign in"
      description="Access your private poker study workspace."
      footer={
        config && (
          <>
            <Link href="/forgot-password" className={authLinkClass}>
              Forgot password?
            </Link>
            {config.allowRegistration && (
              <Link href="/register" className={authLinkClass}>
                Create account
              </Link>
            )}
          </>
        )
      }
    >
      {status === "password-updated" && (
        <p
          role="status"
          className="mb-4 rounded-md border border-primary/25 bg-primary/10 p-3 text-sm"
        >
          Password updated. Sign in with your new password.
        </p>
      )}
      {config ? (
        <AuthForm action={login} mode="login" next={safeWorkspacePath(next)} />
      ) : (
        <p
          role="status"
          className="rounded-md bg-muted p-3 text-sm text-muted-foreground"
        >
          Authentication is unavailable in this environment.
        </p>
      )}
    </AuthPage>
  );
}
