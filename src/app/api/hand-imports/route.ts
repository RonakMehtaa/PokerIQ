import {
  importContext,
  importResponse,
  readStartRequest,
  responseJson,
} from "@/application/poker/imports/http";

export function GET(request: Request) {
  return importResponse(async () =>
    responseJson(await (await importContext(request)).repo.list()),
  );
}
export function POST(request: Request) {
  return importResponse(async () => {
    const { service } = await importContext(request);
    const body = await readStartRequest(request);
    return responseJson(
      await service.start(body.id, body.files, body.attested),
    );
  });
}
