import { diagnosticStudy } from "@/application/poker/diagnostics/http";
import {
  validateDiagnostic,
  relatedReport,
} from "@/application/poker/diagnostics/model";
import { boundedBytes, responseJson } from "@/application/poker/imports/http";
import { historicalQueue } from "@/data/supabase/historical-study";
import { savedTopic } from "@/application/poker/diagnostics/opportunities";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import { metrics, type Metric } from "@/application/poker/analysis/model";
import { readDrill } from "@/application/poker/analysis/report";
import { diagnosticFingerprint } from "@/data/supabase/diagnostics-repository";

export const maxDuration = 30;
export async function POST(request: Request) {
  try {
    const { repository, analysis, db } = await diagnosticStudy(
      request.method,
      request.headers.get("origin"),
    );
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return responseJson({ message: "Expected a diagnostic request." }, 415);
    const body = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        await boundedBytes(request, 14000),
      ),
    );
    if (!body || typeof body !== "object" || Array.isArray(body))
      return responseJson({ message: "Invalid diagnostic request." }, 400);
    if (body.action === "save_opportunity") {
      const topic = savedTopic(body.config);
      if (!topic)
        return responseJson({ message: "Choose a valid study topic." }, 400);
      const current = await historicalQueue(
        db,
        topic.scope,
        topic.finding,
        0,
        0,
      );
      if (!current.total)
        return responseJson(
          { message: "There are no matching historical hands to save." },
          400,
        );
      return responseJson(
        await repository.saveOpportunity(topic, current.fingerprint),
      );
    }
    if (body.action === "attach_opportunity") {
      if (!isUuid(body.id) || !isUuid(body.hand))
        return responseJson({ message: "Choose a study topic and hand." }, 400);
      return responseJson(
        await repository.attachOpportunity(body.id, body.hand),
      );
    }
    if (body.action === "run") {
      const config = validateDiagnostic(body.config);
      const [snapshot, finances] = await Promise.all([
        repository.snapshot(config),
        repository.finances(config),
      ]);
      return responseJson({
        snapshot,
        finances,
        fingerprint: diagnosticFingerprint(snapshot),
      });
    }
    if (body.action === "support") {
      const config = validateDiagnostic(body.config);
      if (!Object.hasOwn(metrics, body.metric ?? ""))
        return responseJson({ message: "Choose a valid metric." }, 400);
      const report = relatedReport(config, body.metric as Metric);
      const { rows, total } = await analysis.report(
        report,
        0,
        8,
        readDrill(body, report),
        true,
      );
      return responseJson({
        rows: rows.map((row) => ({
          id: row.hand_id,
          name: row.native_hand_id ?? row.hand_id.slice(0, 8),
          time: row.occurred_at,
          reviewed: row.reviewed,
          revision: row.revision_id,
          anchor: row.anchor,
          idx: row.idx,
        })),
        total,
      });
    }
    return responseJson(await repository.write(body));
  } catch (error) {
    return error instanceof ImportError
      ? responseJson({ message: error.message }, error.status)
      : responseJson(
          {
            message:
              error instanceof Error && error.name === "Error"
                ? error.message
                : "Check your diagnostic configuration.",
          },
          400,
        );
  }
}
