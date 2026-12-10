import { createSupabaseServerClient } from "@/data/supabase/server";
import { getAuthConfig } from "@/data/supabase/config";
import { ArchiveRepository } from "@/data/supabase/archive-repository";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import {
  noStore,
  readStartRequest,
  responseJson,
} from "@/application/poker/imports/http";
import { archiveLimits } from "@/application/poker/archive/format";
import { csvKinds, csvRows, handCsv } from "@/application/poker/archive/csv";

export const maxDuration = 60;
export const runtime = "nodejs";

async function archiveRoute(
  request: Request,
  work: (repo: ArchiveRepository) => Promise<Response>,
) {
  try {
    const config = getAuthConfig();
    if (!config)
      throw new ImportError(
        503,
        "archive_environment",
        "Archives are unavailable in this environment.",
      );
    if (
      request.method !== "GET" &&
      request.headers.get("origin") !== config.origin
    )
      throw new ImportError(
        403,
        "archive_origin",
        "Open Data Management in the PokerIQ workspace.",
      );
    const db = await createSupabaseServerClient(
      config,
      request.method !== "GET",
    );
    const claims = await db.auth.getClaims();
    const owner = claims.data?.claims.sub;
    if (claims.error || !isUuid(owner))
      throw new ImportError(
        401,
        "archive_auth",
        "Sign in to manage PokerIQ data.",
      );
    return await work(new ArchiveRepository(db, owner));
  } catch (error) {
    if (error instanceof ImportError)
      return responseJson(
        { code: error.code, message: error.message },
        error.status,
      );
    return responseJson(
      {
        code: "archive_retry",
        message: "The archive operation was interrupted. Retry to continue.",
      },
      503,
    );
  }
}

export async function GET(request: Request) {
  return archiveRoute(request, async (repo) => {
    const params = new URL(request.url).searchParams;
    const id = params.get("job");
    if (isUuid(id)) return responseJson(await repo.job(id));
    const kind = csvKinds.find((value) => value === params.get("csv"));
    if (kind) {
      const rows =
        kind === "hands"
          ? handCsv(await repo.handSummaries())
          : csvRows(kind, await repo.snapshot());
      const enc = new TextEncoder();
      const stream = new ReadableStream({
        pull(controller) {
          const row = rows.next();
          if (row.done) controller.close();
          else controller.enqueue(enc.encode(row.value));
        },
      });
      return new Response(stream, {
        headers: {
          ...noStore,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="PokerIQ-${kind}.csv"`,
        },
      });
    }
    return responseJson(await repo.recent());
  });
}

export async function POST(request: Request) {
  return archiveRoute(request, async (repo) => {
    const body = await readStartRequest(request);
    const theme =
      body.theme === "light" || body.theme === "dark" ? body.theme : undefined;
    if (body.action === "export") {
      await repo.cleanup();
      return responseJson(
        await repo.prepareExport(body.originals === true, theme),
      );
    }
    if (body.action === "start") {
      const size = body.size;
      if (
        typeof size !== "number" ||
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > archiveLimits.compressed
      )
        throw new ImportError(
          413,
          "archive_size",
          "Choose a PokerIQ ZIP up to 40 MiB.",
        );
      await repo.cleanup();
      return responseJson(await repo.start(size), 201);
    }
    if (!isUuid(body.id))
      throw new ImportError(404, "archive_job", "This restore is unavailable.");
    if (body.action === "preview")
      return responseJson(await repo.preview(body.id));
    if (
      body.action === "step" &&
      typeof body.expected === "number" &&
      Number.isSafeInteger(body.expected) &&
      body.expected >= 0
    )
      return responseJson(await repo.step(body.id, body.expected));
    throw new ImportError(
      400,
      "archive_action",
      "Choose a supported archive operation.",
    );
  });
}
