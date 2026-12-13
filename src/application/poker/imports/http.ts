import "server-only";
import { getAuthConfig } from "@/data/supabase/config";
import { createSupabaseServerClient } from "@/data/supabase/server";
import { SupabaseImportRepository } from "@/data/supabase/import-repository";
import { HandImportService } from "./service";
import { ImportError, isUuid } from "./model";

export async function importContext(request: Request) {
  const config = getAuthConfig();
  if (!config)
    throw new ImportError(
      503,
      "import_unavailable",
      "Imports are unavailable in this environment.",
    );
  if (
    request.method !== "GET" &&
    request.headers.get("origin") !== config.origin
  )
    throw new ImportError(
      403,
      "origin",
      "Submit imports from the PokerIQ workspace.",
    );
  const supabase = await createSupabaseServerClient(config, true);
  const result = await supabase.auth.getClaims();
  if (result.error || !isUuid(result.data?.claims.sub))
    throw new ImportError(
      401,
      "unauthorized",
      "Sign in to import hand histories.",
    );
  const repo = new SupabaseImportRepository(supabase, result.data.claims.sub);
  return {
    repo,
    service: new HandImportService(repo),
    supabase,
    owner: result.data.claims.sub,
  };
}

export async function boundedBytes(
  request: Request,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const advertised = request.headers.get("content-length");
  if (advertised && Number(advertised) > limit)
    throw new ImportError(
      413,
      "request_size",
      "The upload exceeds its size limit.",
    );
  const reader = request.body?.getReader();
  if (!reader)
    throw new ImportError(400, "empty_request", "The request has no content.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new ImportError(
          413,
          "request_size",
          "The upload exceeds its size limit.",
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export const noStore = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
export const responseJson = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: noStore });
export async function importResponse(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ImportError)
      return responseJson(
        { code: error.code, message: error.message },
        error.status,
      );
    return responseJson(
      {
        code: "import_unavailable",
        message: "Import processing was interrupted. Try again to resume.",
      },
      503,
    );
  }
}

export async function readStartRequest(
  request: Request,
): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new ImportError(
      415,
      "request_type",
      "Expected an import file manifest.",
    );
  const bytes = await boundedBytes(request, 8192);
  try {
    const value: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (value && typeof value === "object" && !Array.isArray(value))
      return value as Record<string, unknown>;
  } catch {
    /* A malformed manifest shares the response below. */
  }
  throw new ImportError(
    400,
    "manifest",
    "The import file manifest is invalid.",
  );
}

export function routeId(value: string) {
  if (!isUuid(value))
    throw new ImportError(404, "not_found", "This import item was not found.");
  return value;
}
