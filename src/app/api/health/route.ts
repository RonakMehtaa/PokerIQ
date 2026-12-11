import { applicationVersion, releaseCommit } from "@/lib/release";

export function GET() {
  return Response.json(
    { status: "ok", version: applicationVersion, commit: releaseCommit },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
