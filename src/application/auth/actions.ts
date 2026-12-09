"use server";

import { redirect } from "next/navigation";
import { getAuthConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { safeWorkspacePath } from "./destinations";
import { readEmail, readNewPassword, readText } from "./validation";
import type { AuthState } from "./state";

const unavailable: AuthState = {
  error: "Authentication is unavailable in this environment.",
};

export async function login(
  _state: AuthState,
  form: FormData,
): Promise<AuthState> {
  const config = getAuthConfig();
  if (!config) return unavailable;
  const email = readEmail(form);
  const password = readText(form, "password");
  if (!email || !password || password.length > 256)
    return { error: "Enter your email and password." };

  const client = await createSupabaseServerClient(config, true);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed")
    return { error: "Verify your email before signing in." };
  if (error?.status === 429)
    return { error: "Too many attempts. Try again shortly." };
  if (error)
    return {
      error: "Unable to sign in. Check your email and password and try again.",
    };
  redirect(safeWorkspacePath(form.get("next")));
}

export async function register(
  _state: AuthState,
  form: FormData,
): Promise<AuthState> {
  const config = getAuthConfig();
  if (!config) return unavailable;
  if (!config.allowRegistration)
    return { error: "This workspace is invite-only." };
  const email = readEmail(form);
  if (!email) return { error: "Enter a valid email address." };
  const input = readNewPassword(form);
  if (input.error) return { error: input.error };

  const client = await createSupabaseServerClient(config, true);
  const { data, error } = await client.auth.signUp({
    email,
    password: input.password,
    options: { emailRedirectTo: new URL("/auth/callback", config.origin).href },
  });
  if (error?.status === 429)
    return { error: "Too many requests. Try again shortly." };
  if (error?.code === "signup_disabled")
    return { error: "This workspace is invite-only." };
  if (error && error.code !== "user_already_exists")
    return {
      error:
        "Unable to request registration. Try again later or contact the workspace owner.",
    };
  if (data?.session) await client.auth.signOut({ scope: "local" });
  redirect("/verify-email");
}

export async function forgotPassword(
  _state: AuthState,
  form: FormData,
): Promise<AuthState> {
  const config = getAuthConfig();
  if (!config) return unavailable;
  const email = readEmail(form);
  if (!email) return { error: "Enter a valid email address." };

  const client = await createSupabaseServerClient(config, true);
  const { error } = await client.auth.resetPasswordForEmail(email, {
    redirectTo: new URL("/auth/recovery", config.origin).href,
  });
  if (error?.status === 429)
    return { error: "Too many requests. Try again shortly." };
  return {
    success:
      "If this address can receive account email, a reset link will arrive shortly. Open it in this browser.",
  };
}

export async function resetPassword(
  _state: AuthState,
  form: FormData,
): Promise<AuthState> {
  const config = getAuthConfig();
  if (!config) return unavailable;

  const input = readNewPassword(form);
  if (input.error) return { error: input.error };
  const client = await createSupabaseServerClient(config, true);
  const { data, error } = await client.auth.getUser();
  if (error || !data.user)
    return { error: "Your reset session expired. Request a new link." };
  const update = await client.auth.updateUser({ password: input.password });
  if (update.error?.code === "same_password")
    return { error: "Choose a different password from your current one." };
  if (update.error)
    return {
      error:
        "Unable to update your password. Request a fresh reset link and try again.",
    };

  const signOut = await client.auth.signOut({ scope: "global" });
  if (signOut.error) await client.auth.signOut({ scope: "local" });
  redirect("/login?status=password-updated");
}

export async function signOut() {
  const config = getAuthConfig();
  if (config) {
    const client = await createSupabaseServerClient(config, true);
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) redirect("/settings?status=signout-error");
  }
  redirect("/login");
}
