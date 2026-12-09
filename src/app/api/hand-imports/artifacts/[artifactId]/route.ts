import { Buffer } from "node:buffer";
import {
  importContext,
  importResponse,
  noStore,
  routeId,
} from "@/application/poker/imports/http";

export function GET(
  request: Request,
  { params }: { params: Promise<{ artifactId: string }> },
) {
  return importResponse(async () => {
    const { repo } = await importContext(request);
    const original = await repo.artifact(routeId((await params).artifactId));
    return new Response(Buffer.from(original.bytes), {
      headers: {
        ...noStore,
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": "attachment; filename=pokeriq-hand-history.txt",
        "Content-Length": original.bytes.length.toString(),
      },
    });
  });
}
