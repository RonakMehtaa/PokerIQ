import { OfflineWorkspace } from "@/components/pwa/offline-workspace";

export const dynamic = "force-static";
export const metadata = {
  title: "Offline Logger",
  robots: { index: false, follow: false },
};
export default function Page() {
  // Public shell only. The client unlocks local encrypted data after hydration.
  return <OfflineWorkspace />;
}
