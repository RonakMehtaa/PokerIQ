import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { themeInitialization } from "@/components/workspace/theme";
import { publicEnv } from "@/lib/env";
import { RegisterWorker } from "@/components/pwa/register";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: publicEnv.appName, template: `%s | ${publicEnv.appName}` },
  appleWebApp: { capable: true, title: "PokerIQ", statusBarStyle: "default" },
  icons: { icon: "/pwa/icon-192.png", apple: "/pwa/apple-touch.png" },
  description: "A post-session poker study workspace for No-Limit Hold’em.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#10151d",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitialization }} />
      </head>
      <body>
        <RegisterWorker />
        {children}
      </body>
    </html>
  );
}
