import { variance } from "@/application/poker/math/http";
import { responseJson, noStore } from "@/application/poker/imports/http";
import { ImportError } from "@/application/poker/imports/model";
import { cell } from "@/application/poker/archive/csv";

export const maxDuration = 30;
export async function POST(request: Request) {
  try {
    const { repo } = await variance(
      {},
      request.method,
      request.headers.get("origin"),
    );
    return responseJson(
      await repo.advance(
        new URL(request.url).searchParams.get("retry") === "1",
      ),
    );
  } catch (error) {
    if (error instanceof ImportError)
      return responseJson({ message: error.message }, error.status);
    return responseJson(
      {
        message:
          "Adjustment processing was interrupted. Start another batch to resume.",
      },
      503,
    );
  }
}

const columns = [
  "hand_id",
  "revision_id",
  "native_id",
  "stamp",
  "unit",
  "source",
  "stakes",
  "starting",
  "position_name",
  "coverage",
  "status",
  "reason",
  "actual",
  "award",
  "expected_micro",
  "delta_micro",
  "adjusted_micro",
  "street",
  "sequence",
  "method",
  "engine",
  "definition",
  "equity_n",
  "equity_d",
  "standard_error",
  "outcomes",
  "samples",
  "seed",
  "fingerprint",
  "contenders",
] as const;
export async function GET(request: Request) {
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const { repo, filter } = await variance(query);
    const rows = await repo.rows(filter, 0, 10001);
    if (rows.length > 10000)
      return responseJson(
        { message: "Narrow the selection to 10,000 hands or fewer." },
        413,
      );
    const filters = JSON.stringify(filter);
    const lines = [
      ["applied_filters", ...columns].map(cell).join(","),
      ...rows.map((row) =>
        [filters, ...columns.map((key) => row[key])].map(cell).join(","),
      ),
    ];
    return new Response(lines.join("\r\n") + "\r\n", {
      headers: {
        ...noStore,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="PokerIQ-all-in-adjustment.csv"',
      },
    });
  } catch (error) {
    if (error instanceof ImportError)
      return responseJson({ message: error.message }, error.status);
    return responseJson(
      { message: "The adjustment export could not be generated." },
      503,
    );
  }
}
