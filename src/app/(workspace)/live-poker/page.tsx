import { requireIdentity } from "@/application/auth/session";
import { LiveWorkspace } from "@/components/live/workspace";

export const metadata = { title: "Live Poker" };
export default async function LivePokerPage() {
  const { id } = await requireIdentity();
  return <LiveWorkspace owner={id} />;
}
