import { finance } from "@/application/poker/finance/http";
import {
  handGroups,
  sessionGroups,
  periodParam,
} from "@/application/poker/finance/filters";
import { cell } from "@/application/poker/archive/csv";
import { noStore, responseJson } from "@/application/poker/imports/http";
import { ImportError } from "@/application/poker/imports/model";
import { coreVersion } from "@/domain/poker/statistics/model";
import { advancedVersion } from "@/domain/poker/statistics/advanced-model";
import type { Query } from "@/application/poker/statistics/study";

export async function GET(request: Request) {
  try {
    const query = Object.fromEntries(
      new URL(request.url).searchParams,
    ) as Query;
    const kind = query.export;
    if (
      kind !== "sessions" &&
      kind !== "hands" &&
      kind !== "summary" &&
      kind !== "groups"
    )
      return responseJson(
        { message: "Choose a supported financial export." },
        400,
      );
    const { repo, state } = await finance(query);
    const basis =
      kind === "hands" || query.basis === "hand" ? "hand" : "session";
    const period = periodParam(query.period);
    const groups = basis === "hand" ? handGroups : sessionGroups;
    const group =
      typeof query.group === "string" && Object.hasOwn(groups, query.group)
        ? query.group
        : basis === "session"
          ? "venue"
          : "source";
    let rows: Record<string, unknown>[],
      selectedUnit: string | null = null;
    if (kind === "sessions")
      rows = await repo.exportFinancialSessions(state.scope);
    else if (kind === "hands")
      rows = await repo.financeHandRows(
        {
          ...state.scope,
          reconciled: query.reconciled === "true" ? "true" : "",
          measurement: query.measurement === "bb" ? "bb" : "money",
        },
        0,
        10001,
      );
    else if (basis === "hand") {
      const result = await repo.handFinance(
        state.scope,
        group,
        period,
        "money",
      );
      selectedUnit = result.unit;
      rows =
        kind === "summary"
          ? [
              {
                ...result.totals,
                coverage: result.coverage,
                bbStakes: result.bbStakes,
              },
            ]
          : result.groups;
    } else {
      const result = await repo.sessionFinance(state.scope, group, period);
      selectedUnit = result.unit;
      rows = kind === "summary" ? [{ ...result.totals }] : result.groups;
    }
    if (rows.length > 10000)
      return responseJson(
        {
          message:
            "This report exceeds 10,000 rows. Narrow the date range and retry.",
        },
        413,
      );
    const fields = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const meta = [
      "accounting_basis",
      "reporting_unit",
      "core_version",
      "advanced_version",
      "applied_filters",
    ];
    const header = [...meta, ...fields].map(cell).join(",") + "\r\n";
    const encoded = JSON.stringify(state.scope);
    function value(v: unknown) {
      return v != null && typeof v === "object" ? JSON.stringify(v) : v;
    }
    const generator = (function* () {
      yield header;
      for (const row of rows)
        yield (
          [
            basis === "hand"
              ? "reconciled hand ledger"
              : "recorded session ledger",
            row.unit ?? selectedUnit,
            basis === "hand" ? coreVersion : "",
            basis === "hand" ? advancedVersion : "",
            encoded,
            ...fields.map((key) => value(row[key])),
          ]
            .map(cell)
            .join(",") + "\r\n"
        );
    })();
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      pull(controller) {
        const line = generator.next();
        if (line.done) controller.close();
        else controller.enqueue(encoder.encode(line.value));
      },
    });
    return new Response(stream, {
      headers: {
        ...noStore,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="PokerIQ-finance-${kind}.csv"`,
      },
    });
  } catch (error) {
    if (error instanceof ImportError)
      return responseJson({ message: error.message }, error.status);
    return responseJson(
      { message: "The report export could not be prepared." },
      503,
    );
  }
}
