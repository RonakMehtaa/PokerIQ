import type { Metadata } from "next";
import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/workspace/shell";
import { themeInitialization } from "@/components/workspace/theme";
import { publicEnv } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: publicEnv.appName, template: `%s | ${publicEnv.appName}` },
  description: "A post-session poker study workspace for No-Limit Hold’em.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitialization }} />
      </head>
      <body>
        <WorkspaceShell appName={publicEnv.appName}>{children}</WorkspaceShell>
      </body>
    </html>
  );
}
