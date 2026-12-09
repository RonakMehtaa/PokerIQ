import {
  boundedBytes,
  importContext,
  importResponse,
  responseJson,
  routeId,
} from "@/application/poker/imports/http";
import { ImportError, importLimits } from "@/application/poker/imports/model";

type Context = { params: Promise<{ batchId: string }> };
export const maxDuration = 30;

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
    const index = new URL(request.url).searchParams.get("file");
    if (index === null || !/^[0-3]$/.test(index))
      throw new ImportError(404, "file_not_found", "This file was not found.");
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
        Number(index),
        await boundedBytes(request, importLimits.fileBytes),
      ),
    );
  });
}

export function POST(request: Request, { params }: Context) {
  return importResponse(async () => {
    const { service } = await importContext(request);
    return responseJson(await service.step(routeId((await params).batchId)));
  });
}
