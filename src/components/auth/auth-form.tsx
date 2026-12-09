"use client";

import { useActionState } from "react";
import { LoaderCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { AuthState } from "@/application/auth/state";

const inputClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground";

type Mode = "login" | "register" | "forgot" | "reset";

export function AuthForm({
  action,
  mode,
  next = "/",
}: {
  action: (state: AuthState, data: FormData) => Promise<AuthState>;
  mode: Mode;
  next?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const needsEmail = mode !== "reset";
  const newPassword = mode === "register" || mode === "reset";
  const titles = {
    login: "Sign in",
    register: "Create account",
    forgot: "Send reset link",
    reset: "Update password",
  };

  return (
    <form action={formAction} className="space-y-4">
      {mode === "login" && <input type="hidden" name="next" value={next} />}
      <fieldset disabled={pending} className="space-y-3.5">
        {needsEmail && (
          <label className="grid gap-1.5 text-sm font-medium">
            Email address
            <input
              className={inputClass}
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="you@example.com"
            />
          </label>
        )}
        {mode !== "forgot" && (
          <label className="grid gap-1.5 text-sm font-medium">
            {newPassword ? "New password" : "Password"}
            <input
              className={inputClass}
              type="password"
              name="password"
              autoComplete={newPassword ? "new-password" : "current-password"}
              required
              minLength={newPassword ? 12 : undefined}
              maxLength={newPassword ? 72 : 256}
            />
            {newPassword && (
              <span className="text-xs font-normal text-muted-foreground">
                Use at least 12 characters.
              </span>
            )}
          </label>
        )}
        {newPassword && (
          <label className="grid gap-1.5 text-sm font-medium">
            Confirm password
            <input
              className={inputClass}
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={72}
            />
          </label>
        )}
        <button
          type="submit"
          className={buttonVariants(
            "default",
            "w-full disabled:cursor-wait disabled:opacity-70",
          )}
        >
          {pending && (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          )}
          {pending ? "Please wait…" : titles[mode]}
        </button>
      </fieldset>
      {state.error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {state.error}
        </p>
      )}
      {state.success && (
        <p
          role="status"
          className="rounded-md border border-primary/25 bg-primary/10 p-3 text-sm text-foreground"
        >
          {state.success}
        </p>
      )}
    </form>
  );
}
