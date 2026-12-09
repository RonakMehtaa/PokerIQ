import { library } from "@/application/poker/library/http";
import { boundedBytes, responseJson } from "@/application/poker/imports/http";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import { object } from "@/application/poker/live/validation";

export async function POST(request: Request) {
  try {
    const { repo } = await library(
      request.method,
      request.headers.get("origin"),
    );
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      throw new ImportError(415, "library_type", "Expected a hand form.");
    const body = object(
      JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await boundedBytes(request, 65_536),
        ),
      ),
    );
    if (!isUuid(body.id))
      throw new ImportError(400, "library_id", "Invalid hand identifier.");
    const result =
      body.action === "build" || body.action === "preview"
        ? await repo.builder(body.id, body, body.action === "preview")
        : await repo.write(body.id, body);
    return responseJson(result);
  } catch (error) {
    if (error instanceof ImportError)
      return responseJson({ message: error.message }, error.status);
    if (
      error instanceof RangeError ||
      error instanceof TypeError ||
      error instanceof SyntaxError
    )
      return responseJson(
        { message: "Check the submitted cards, amounts, and actions." },
        400,
      );
    return responseJson(
      { message: "The hand could not be saved. Try again." },
      503,
    );
  }
}
