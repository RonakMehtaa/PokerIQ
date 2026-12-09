import { requireIdentity } from "@/application/auth/session";
import { LiveWorkspace } from "@/components/live/workspace";

export const metadata = { title: "Live Poker" };
export default async function LivePokerPage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string }>;
}) {
  const { id } = await requireIdentity();
  return (
    <LiveWorkspace
      owner={id}
      initialSession={(await searchParams).session ?? null}
    />
  );
}
