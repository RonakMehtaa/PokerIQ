"use client";

import { ChevronRight, Menu, Spade, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { sectionIcons } from "./section-icons";
import { getSection, overview, sectionHref, sections } from "./sections";

const navigation = [
  [overview, ...sections.slice(0, 5)],
  sections.slice(5, 8),
  sections.slice(8),
];

function Navigation({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <nav
      aria-label="Workspace navigation"
      className="flex-1 overflow-y-auto px-3 py-5"
    >
      {navigation.map((group, index) => (
        <div
          key={group[0].label}
          className={cn(
            "space-y-1",
            index > 0 && "mt-3 border-t border-border pt-3",
          )}
        >
          {group.map((section) => {
            const href = sectionHref(section);
            const Icon = sectionIcons[section.slug];
            const active = pathname === href;

            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                {section.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function Brand({
  appName,
  onNavigate,
}: {
  appName: string;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href="/"
      onClick={onNavigate}
      className="inline-flex items-center gap-3 rounded-md"
    >
      <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
        <Spade size={18} aria-hidden="true" />
      </span>
      <span className="text-lg font-bold tracking-tight">{appName}</span>
    </Link>
  );
}

export function WorkspaceShell({
  appName,
  children,
}: {
  appName: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const current = pathname === "/" ? overview : getSection(pathname.slice(1));
  const closeMobileMenu = () => dialog.current?.close();

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-40 focus:rounded focus:bg-card focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-58 flex-col border-r border-border bg-sidebar lg:flex">
        <div className="flex h-17 shrink-0 items-center border-b border-border px-5">
          <Brand appName={appName} />
        </div>
        <Navigation pathname={pathname} />
      </aside>
      <div className="min-w-0 lg:pl-58">
        <header className="sticky top-0 z-10 flex h-17 items-center gap-4 border-b border-border bg-background/95 px-5 backdrop-blur md:px-8">
          <button
            type="button"
            aria-label="Open navigation"
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
            className="grid size-9 place-items-center rounded-lg border border-border hover:bg-accent lg:hidden"
          >
            <Menu size={19} aria-hidden="true" />
          </button>
          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="text-muted-foreground">Workspace</span>
            <ChevronRight
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
            <span className="truncate font-medium">
              {current?.label ?? "Page not found"}
            </span>
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-380 px-5 py-7 outline-none md:px-8 md:py-9"
        >
          {children}
        </main>
      </div>
      <dialog
        ref={dialog}
        aria-label="Navigation"
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-border bg-sidebar p-0 text-foreground backdrop:bg-black/65"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-17 shrink-0 items-center justify-between border-b border-border px-5">
            <Brand appName={appName} onNavigate={closeMobileMenu} />
            <button
              type="button"
              aria-label="Close navigation"
              onClick={closeMobileMenu}
              className="grid size-9 place-items-center rounded-lg hover:bg-accent"
            >
              <X size={19} aria-hidden="true" />
            </button>
          </div>
          <Navigation pathname={pathname} onNavigate={closeMobileMenu} />
        </div>
      </dialog>
    </>
  );
}
