import { analysis } from "@/application/poker/analysis/http";
import {
  columns,
  metrics,
  validateConfig,
} from "@/application/poker/analysis/model";
import {
  comparisonDifference,
  decode,
  formatTally,
  groupLabel,
  readDrill,
  type Tally,
} from "@/application/poker/analysis/report";
import { cell } from "@/application/poker/archive/csv";
import {
  boundedBytes,
  noStore,
  responseJson,
} from "@/application/poker/imports/http";
import { ImportError, isUuid } from "@/application/poker/imports/model";

export const maxDuration = 30;
const csvLine = (row: unknown[]) => row.map(cell).join(",") + "\r\n";
function errorResponse(error: unknown) {
  return error instanceof ImportError
    ? responseJson({ message: error.message }, error.status)
    : responseJson(
        {
          message:
            "This report request is invalid or uses an unsupported configuration.",
        },
        400,
      );
}
export async function POST(request: Request) {
  try {
    const repo = await analysis(request.method, request.headers.get("origin"));
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      throw new ImportError(
        415,
        "analysis_type",
        "Expected a report configuration.",
      );
    const body = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        await boundedBytes(request, 16000),
      ),
    );
    if (body.id !== undefined && !isUuid(body.id))
      throw new Error("Invalid ID");
    if (body.action === "delete" && body.id) {
      await repo.remove(body.id);
      return responseJson({ deleted: true });
    }
    if (body.action === "save")
      return responseJson({
        id: await repo.save(validateConfig(body.config), body.id),
      });
    throw new Error("Invalid action");
  } catch (error) {
    return errorResponse(error);
  }
}
export async function GET(request: Request) {
  try {
    const repo = await analysis();
    const query = Object.fromEntries(new URL(request.url).searchParams);
    if (query.export === "config") {
      const saved = isUuid(query.id) ? await repo.one(query.id) : null;
      return new Response(
        JSON.stringify(saved?.definition ?? decode(query.a), null, 2),
        {
          headers: {
            ...noStore,
            "Content-Type": "application/json; charset=utf-8",
            "Content-Disposition":
              'attachment; filename="PokerIQ-report-config.json"',
          },
        },
      );
    }
    const config = decode(query.a),
      drill = readDrill(query, config);
    const matches = query.export === "hands";
    const report = await repo.report(
      config,
      0,
      matches ? 5001 : 1,
      drill,
      matches,
    );
    if (matches && report.total > 5000)
      throw new ImportError(
        413,
        "analysis_export",
        "Narrow the export to 5,000 hands or fewer.",
      );
    if (!matches && report.groups_over_limit)
      throw new ImportError(
        413,
        "analysis_export",
        "Narrow the report to 400 groups or fewer.",
      );
    const metadata = [
      "report_name",
      "generated_at",
      "filter_spec",
      "report_definition",
      "match_count_a",
      "match_count_b",
      "overlap",
      "selective_a",
      "selective_b",
      "pending_a",
      "pending_b",
    ];
    const meta = [
      config.name,
      report.generated_at,
      JSON.stringify({ a: config.sample, b: config.compare, drill }),
      "analysis-1",
      report.count_a,
      report.count_b,
      report.overlap,
      report.selective_a,
      report.selective_b,
      report.pending_a,
      report.pending_b,
    ];
    const body = (function* () {
      if (matches) {
        yield csvLine([
          ...metadata,
          "hand_id",
          "revision_id",
          "unit",
          ...config.columns.map((c) => columns[c]),
          "exclusion",
          "accounting_basis",
          "net_definition",
          "adjustment_definition",
        ]);
        for (const row of report.rows)
          yield csvLine([
            ...meta,
            row.hand_id,
            row.revision_id,
            row.facts.unit,
            ...config.columns.map((c) => row.facts[c]),
            row.reason,
            "reconciled ledger and covered runout",
            "core-nlhe-1",
            "all-in-nlhe-1",
          ]);
        return;
      }
      yield csvLine([
        ...metadata,
        "sample",
        "group",
        "secondary_group",
        "metric",
        "unit",
        "accounting_basis",
        "metric_version",
        "metric_definition",
        "value",
        "numerator",
        "denominator",
        "opportunities",
        "qualified",
        "pending",
        "failed",
        "selective",
        "difference_a_minus_b",
      ]);
      const emit = (
        row: Tally,
        side: string,
        first = "",
        second = "",
        diff = "",
      ) =>
        csvLine([
          ...meta,
          side,
          first,
          second,
          row.metric,
          row.unit,
          metrics[row.metric].basis,
          metrics[row.metric].version,
          JSON.stringify(metrics[row.metric]),
          formatTally(row),
          row.n,
          row.d,
          row.opportunities,
          row.qualified,
          row.pending,
          row.failed,
          row.selective,
          diff,
        ]);
      for (const side of ["a", "b"] as const)
        for (const row of report.summaries[side] ?? []) {
          const b =
            side === "a"
              ? report.summaries.b?.find(
                  (m) => m.metric === row.metric && m.unit === row.unit,
                )
              : undefined;
          yield emit(
            row,
            side,
            "",
            "",
            b &&
              (row.unit !== "rate" ||
                config.sample.population === config.compare?.population)
              ? comparisonDifference(row, b)
              : "",
          );
        }
      for (const group of report.groups)
        for (const row of group.metrics)
          yield emit(
            row,
            group.sample,
            groupLabel(group.g1),
            config.groups.length === 2 ? groupLabel(group.g2) : "",
          );
    })();
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        pull(controller) {
          const next = body.next();
          if (next.done) controller.close();
          else controller.enqueue(encoder.encode(next.value));
        },
      }),
      {
        headers: {
          ...noStore,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="PokerIQ-analysis.csv"',
        },
      },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
