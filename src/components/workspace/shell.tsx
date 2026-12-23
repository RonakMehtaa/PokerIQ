"use client";

import {
  ChevronRight,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { sectionIcons } from "./section-icons";
import { getSection, overview, sectionHref } from "./sections";
import { toggleTheme } from "./theme";
import { sharedAnalyticalUrl } from "@/application/poker/analytics/scope";

const groups = [
  {
    label: "Analysis",
    slugs: [
      "statistics",
      "hand-history",
      "sessions",
      "leak-analysis",
      "hand-lab",
    ],
  },
  {
    label: "Study tools",
    slugs: ["hand-replayer", "reports", "calculators", "players"],
  },
  { label: "Management", slugs: ["import-data", "settings"] },
  { label: "Live", slugs: ["live-poker"] },
] as const;

const analyticalRoutes = [
  "/",
  "/statistics",
  "/hand-history",
  "/sessions",
  "/reports",
  "/players",
  "/leak-analysis",
];

function Navigation({
  pathname,
  compact,
  onNavigate,
}: {
  pathname: string;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const search = useSearchParams();
  const query = Object.fromEntries(
    [...new Set(search.keys())].map((key) => [
      key,
      key === "sessions"
        ? search.getAll(key).join(",")
        : (search.get(key) ?? undefined),
    ]),
  );
  return (
    <nav
      aria-label="Workspace navigation"
      className="flex-1 overflow-y-auto px-2.5 py-4"
    >
      {groups.map(({ label, slugs }) => {
        const links = slugs
          .map(getSection)
          .filter((section) => section !== undefined);
        const items = label === "Analysis" ? [overview, ...links] : links;

        return (
          <div
            key={label}
            role="group"
            aria-label={label}
            className={cn(
              "mb-4 space-y-0.5 last:mb-0",
              compact && "mb-2 border-b border-border pb-2 last:border-0",
            )}
          >
            {!compact && (
              <p
                aria-hidden="true"
                className="px-3 pb-1.5 text-[10px] font-semibold tracking-[0.13em] text-muted-foreground uppercase"
              >
                {label}
              </p>
            )}
            {items.map((section) => {
              const href = sectionHref(section);
              // Speech permission is scoped to the Hand Lab document.
              const Destination =
                href === "/hand-lab" || pathname === "/hand-lab" ? "a" : Link;
              const Icon = sectionIcons[section.slug];
              const active =
                pathname === href ||
                (href !== "/" && pathname.startsWith(href + "/"));

              return (
                <Destination
                  key={href}
                  href={
                    analyticalRoutes.includes(href) && search.size > 0
                      ? sharedAnalyticalUrl(
                          href,
                          pathname.startsWith("/sessions/") &&
                            !pathname.startsWith("/sessions/compare") &&
                            !query.sessions &&
                            !query.session
                            ? { ...query, session: pathname.split("/")[2] }
                            : query,
                        )
                      : href
                  }
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  title={compact ? section.label : undefined}
                  className={cn(
                    "flex min-h-8.5 items-center gap-2.5 rounded-md border border-transparent px-3 text-[13px] font-medium transition-colors",
                    compact && "justify-center px-0",
                    active
                      ? "border-primary/20 bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  <Icon
                    size={16}
                    strokeWidth={1.7}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span className={compact ? "sr-only" : undefined}>
                    {section.label}
                  </span>
                </Destination>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

function Brand({
  appName,
  compact,
  onNavigate,
}: {
  appName: string;
  compact?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href="/"
      aria-label={appName}
      onClick={onNavigate}
      className="inline-flex min-w-0 items-center rounded font-bold tracking-tight"
    >
      {compact ? (
        <span aria-hidden="true" className="text-lg text-primary">
          IQ
        </span>
      ) : appName === "PokerIQ" ? (
        <span aria-hidden="true" className="text-[22px]">
          Poker<span className="text-primary">IQ</span>
        </span>
      ) : (
        <span className="truncate text-xl">{appName}</span>
      )}
    </Link>
  );
}

export function WorkspaceShell({
  appName,
  accountMenu,
  children,
}: {
  appName: string;
  accountMenu: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const [compact, setCompact] = useState(false);
  const current =
    pathname === "/" ? overview : getSection(pathname.split("/")[1]);
  const studyBreadcrumbs: Record<string, string> = {
    "/players/compare": "Player comparison",
    "/players/hands": "Supporting hands",
    "/reports/positions": "Positional report",
    "/reports/starting-hands": "Starting-hand matrix",
  };
  const heading =
    studyBreadcrumbs[pathname] ??
    (pathname.startsWith("/players/") ? "Player profile" : current?.label);
  const closeMobileMenu = () => dialog.current?.close();
  const PanelIcon = compact ? PanelLeftOpen : PanelLeftClose;

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-40 focus:rounded focus:bg-card focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <aside
        id="desktop-sidebar"
        className={cn(
          "fixed inset-y-0 left-0 z-20 hidden flex-col border-r border-border bg-sidebar lg:flex",
          compact ? "w-15" : "w-52",
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 items-center border-b border-border px-5",
            compact && "justify-center px-0",
          )}
        >
          <Brand appName={appName} compact={compact} />
        </div>
        <Navigation pathname={pathname} compact={compact} />
      </aside>
      <div className={cn("min-w-0", compact ? "lg:pl-15" : "lg:pl-52")}>
        <header className="sticky top-0 z-10 flex min-h-14 items-center gap-2 border-b border-border bg-background/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur sm:gap-3 md:px-6">
          <button
            type="button"
            aria-label="Open navigation"
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
            className="grid size-11 shrink-0 place-items-center rounded-md border border-border hover:bg-accent lg:hidden"
          >
            <Menu size={17} aria-hidden="true" />
          </button>
          <Link
            href="/live-poker"
            className="inline-flex min-h-11 items-center whitespace-nowrap rounded-md px-2 text-xs font-semibold text-primary md:hidden"
          >
            Live Poker
          </Link>
          <button
            type="button"
            aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!compact}
            aria-controls="desktop-sidebar"
            onClick={() => setCompact(!compact)}
            className="hidden size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground lg:grid"
          >
            <PanelIcon size={17} aria-hidden="true" />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2 text-[13px]">
            <span className="text-muted-foreground">Workspace</span>
            <ChevronRight
              size={13}
              className="shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="truncate font-medium">
              {heading ?? "Page not found"}
            </span>
          </div>
          <button
            type="button"
            aria-label="Toggle color theme"
            title="Toggle color theme"
            onClick={toggleTheme}
            className="grid size-11 shrink-0 place-items-center rounded-md border border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Sun size={16} className="show-in-dark" aria-hidden="true" />
            <Moon size={16} className="show-in-light" aria-hidden="true" />
          </button>
          <div key={pathname} className="shrink-0">
            {accountMenu}
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-420 px-[max(1rem,env(safe-area-inset-left))] py-5 pr-[max(1rem,env(safe-area-inset-right))] outline-none md:px-6 md:py-6"
        >
          {children}
        </main>
      </div>
      <dialog
        ref={dialog}
        aria-label="Navigation"
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-68 max-w-[85vw] border-r border-border bg-sidebar p-0 text-foreground backdrop:bg-black/65"
      >
        <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-5">
            <Brand appName={appName} onNavigate={closeMobileMenu} />
            <button
              type="button"
              aria-label="Close navigation"
              onClick={closeMobileMenu}
              className="grid size-8 place-items-center rounded-md hover:bg-accent"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
          <Navigation pathname={pathname} onNavigate={closeMobileMenu} />
        </div>
      </dialog>
    </>
  );
}
