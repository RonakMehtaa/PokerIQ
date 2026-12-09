import type { Metadata } from "next";
import Link from "next/link";
import { resetPassword } from "@/application/auth/actions";
import { getIdentity } from "@/application/auth/session";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage, authLinkClass } from "@/components/auth/auth-page";

export const metadata: Metadata = { title: "Reset password" };

export default async function ResetPasswordPage() {
  const identity = await getIdentity();
  return (
    <AuthPage
      title="Reset password"
      description={
        identity
          ? "Choose a new password for your PokerIQ account."
          : "Open a valid password reset link in the same browser where you requested it."
      }
      footer={
        <Link
          href={identity ? "/login" : "/forgot-password"}
          className={authLinkClass}
        >
          {identity ? "Back to sign in" : "Request a new link"}
        </Link>
      }
    >
      {identity && <AuthForm action={resetPassword} mode="reset" />}
    </AuthPage>
  );
}
