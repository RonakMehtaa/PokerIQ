import type { Metadata } from "next";
import Link from "next/link";
import { register } from "@/application/auth/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage, authLinkClass } from "@/components/auth/auth-page";
import { getAuthConfig } from "@/data/supabase/config";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  const config = getAuthConfig();
  return (
    <AuthPage
      title="Create account"
      description={
        config?.allowRegistration
          ? "Use an email address you can verify."
          : "The PokerIQ workspace is invite-only. Contact the workspace owner for access."
      }
      footer={
        <Link href="/login" className={authLinkClass}>
          Back to sign in
        </Link>
      }
    >
      {config?.allowRegistration && (
        <AuthForm action={register} mode="register" />
      )}
    </AuthPage>
  );
}
