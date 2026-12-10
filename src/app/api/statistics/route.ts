import { statistics } from "@/application/poker/statistics/http";
import { responseJson } from "@/application/poker/imports/http";
import { ImportError } from "@/application/poker/imports/model";

export const maxDuration = 30;
export async function POST(request: Request) {
  try {
    const repo = await statistics(
      request.method,
      request.headers.get("origin"),
    );
    return responseJson(
      await repo.advance(
        8,
        new URL(request.url).searchParams.get("version") === "advanced",
      ),
    );
  } catch (error) {
    if (error instanceof ImportError)
      return responseJson({ message: error.message }, error.status);
    return responseJson(
      {
        message: "Recalculation was interrupted. Run the next batch to resume.",
      },
      503,
    );
  }
}
