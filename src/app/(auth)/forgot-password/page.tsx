import type { Metadata } from "next";
import Link from "next/link";
import { forgotPassword } from "@/application/auth/actions";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthPage, authLinkClass } from "@/components/auth/auth-page";
import { getAuthConfig } from "@/data/supabase/config";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <AuthPage
      title="Forgot password?"
      description="Request a link to reset your PokerIQ password."
      footer={
        <Link href="/login" className={authLinkClass}>
          Back to sign in
        </Link>
      }
    >
      {getAuthConfig() ? (
        <AuthForm action={forgotPassword} mode="forgot" />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Authentication is unavailable in this environment.
        </p>
      )}
    </AuthPage>
  );
}
