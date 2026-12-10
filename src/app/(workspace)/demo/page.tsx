import type { Metadata } from "next";
import { OverviewDashboard } from "@/components/overview/dashboard";

export const metadata: Metadata = { title: "Synthetic demo" };

export default function OverviewPage() {
  return <OverviewDashboard />;
}
