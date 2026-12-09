import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { publicEnv } from "@/lib/env";

export const authLinkClass =
  "rounded-sm font-semibold text-primary hover:underline";

export function AuthPage({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="grid min-h-svh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link
          href="/login"
          className="mb-5 inline-flex rounded text-xl font-bold tracking-tight"
          aria-label={publicEnv.appName}
        >
          {publicEnv.appName === "PokerIQ" ? (
            <>
              Poker<span className="text-primary">IQ</span>
            </>
          ) : (
            publicEnv.appName
          )}
        </Link>
        <Card className="p-5 sm:p-7">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
          {children && <div className="mt-5">{children}</div>}
          {footer && (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm">
              {footer}
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}
