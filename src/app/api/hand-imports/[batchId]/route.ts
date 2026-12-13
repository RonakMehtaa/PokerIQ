import {
  boundedBytes,
  importContext,
  importResponse,
  responseJson,
  routeId,
} from "@/application/poker/imports/http";
import { StatisticsRepository } from "@/data/supabase/statistics-repository";
import { AdjustmentRepository } from "@/data/supabase/adjustment-repository";
import { ImportError, importLimits } from "@/application/poker/imports/model";

type Context = { params: Promise<{ batchId: string }> };
export const maxDuration = 30;

function fileIndex(request: Request) {
  const index = new URL(request.url).searchParams.get("file");
  if (
    index === null ||
    !/^\d{1,2}$/.test(index) ||
    Number(index) >= importLimits.files
  )
    throw new ImportError(404, "file_not_found", "This file was not found.");
  return Number(index);
}

export function GET(request: Request, { params }: Context) {
  return importResponse(async () => {
    const { repo } = await importContext(request);
    return responseJson(await repo.detail(routeId((await params).batchId)));
  });
}

export function PUT(request: Request, { params }: Context) {
  return importResponse(async () => {
    const { service } = await importContext(request);
    const id = routeId((await params).batchId);
    const index = fileIndex(request);
    const type = request.headers.get("content-type")?.split(";")[0];
    if (type !== "text/plain" && type !== "application/octet-stream")
      throw new ImportError(
        415,
        "file_type",
        "Choose a plain-text .txt hand history file.",
      );
    return responseJson(
      await service.upload(
        id,
        index,
        await boundedBytes(request, importLimits.legacyUploadBytes),
      ),
    );
  });
}

export function POST(request: Request, { params }: Context) {
  return importResponse(async () => {
    const { service, repo, supabase, owner } = await importContext(request);
    const id = routeId((await params).batchId);
    const action = new URL(request.url).searchParams.get("action");
    if (action === "upload")
      return responseJson(
        await service.authorizeUpload(id, fileIndex(request)),
      );
    if (action === "verify")
      return responseJson(await service.verify(id, fileIndex(request)));
    if (action === "derive") {
      const batch = await repo.get(id);
      if (
        !batch.derivation ||
        batch.derivation === "ready" ||
        !["complete", "complete_with_issues", "failed"].includes(batch.status)
      )
        return responseJson({ batch, saved: 0, failed: 0 });
      if (batch.derivation === "all-in") {
        const result = await new AdjustmentRepository(
          supabase,
          owner,
        ).advance();
        if (!result.more) await repo.changeDerivation(id, "all-in", "ready");
        return responseJson({
          batch: await repo.get(id),
          saved: result.saved,
          failed: result.failed,
        });
      }
      const result = await new StatisticsRepository(supabase).advance(
        24,
        batch.derivation === "advanced",
        id,
      );
      if (!result.pending)
        await repo.changeDerivation(
          id,
          batch.derivation,
          batch.derivation === "core" ? "advanced" : "all-in",
        );
      return responseJson({
        batch: await repo.get(id),
        saved: result.saved,
        failed: result.failed,
      });
    }
    return responseJson(await service.step(id));
  });
}
