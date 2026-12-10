import { library } from "@/application/poker/library/http";
import { boundedBytes, responseJson } from "@/application/poker/imports/http";
import { ImportError, isUuid } from "@/application/poker/imports/model";
import { object, str } from "@/application/poker/live/validation";
import type { Street } from "@/domain/poker/hand";

const streets: Street[] = [
  "preflop",
  "flop",
  "turn",
  "river",
  "showdown",
  "settlement",
];
export async function POST(request: Request) {
  try {
    const { db, repo } = await library("POST", request.headers.get("origin"));
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return responseJson({ message: "Expected a study form." }, 415);
    const body = object(
      JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await boundedBytes(request, 24000),
        ),
      ),
    );
    if (!isUuid(body.hand) || !isUuid(body.revision))
      throw new ImportError(400, "study_id", "Choose a valid hand revision.");
    const [eligible, revision] = await Promise.all([
      db
        .from("statistics_active_hands")
        .select("hand_id")
        .eq("hand_id", body.hand)
        .maybeSingle(),
      db
        .from("hand_revisions")
        .select("id")
        .eq("id", body.revision)
        .eq("hand_id", body.hand)
        .eq("sealed", true)
        .maybeSingle(),
    ]);
    if (eligible.error || revision.error)
      throw new Error("Study authorization failed.");
    if (!eligible.data || !revision.data)
      throw new ImportError(
        404,
        "study_hand",
        "This completed hand revision is unavailable.",
      );
    if (body.action === "hand") {
      await repo.write(body.hand, {
        action: "note",
        note: body.note,
        tags: body.tags,
      });
      return responseJson({ saved: true });
    }
    let error;
    if (body.action === "review") {
      error = (
        await db.rpc("set_study_review", {
          p_hand: body.hand,
          p_revision: body.revision,
          p_reviewed: body.reviewed === true,
        })
      ).error;
    } else if (body.action === "observation") {
      const note = str(body.note, 4000);
      const street = streets.find((s) => s === body.street);
      const sequence =
        typeof body.sequence === "number" &&
        Number.isSafeInteger(body.sequence) &&
        body.sequence >= 0 &&
        body.sequence <= 2147483647
          ? body.sequence
          : null;
      if ((!street && sequence === null) || (street && sequence !== null))
        throw new ImportError(
          400,
          "study_focus",
          "Choose a recorded action or street.",
        );
      const event = db
        .from("hand_events")
        .select("sequence")
        .eq("revision_id", body.revision);
      const observed = await (
        street ? event.eq("street", street) : event.eq("sequence", sequence!)
      ).limit(1);
      if (observed.error) throw observed.error;
      if (
        !observed.data.length &&
        street !== "preflop" &&
        street !== "settlement"
      )
        throw new ImportError(
          400,
          "study_focus",
          "This point is unavailable in the selected revision.",
        );
      error = (
        await db.rpc("set_study_observation", {
          p_hand: body.hand,
          p_revision: body.revision,
          p_street: (street ?? null) as Street,
          p_sequence: sequence as number,
          p_body: note,
        })
      ).error;
    } else
      throw new ImportError(
        400,
        "study_action",
        "Choose a supported study action.",
      );
    if (error) {
      if (error.code === "23503" || error.code === "42501")
        throw new ImportError(
          404,
          "study_hand",
          "This completed hand revision is unavailable.",
        );
      throw error;
    }
    return responseJson({ saved: true });
  } catch (error) {
    if (error instanceof ImportError)
      return responseJson({ message: error.message }, error.status);
    if (
      error instanceof SyntaxError ||
      error instanceof TypeError ||
      error instanceof RangeError
    )
      return responseJson({ message: "Check the submitted study notes." }, 400);
    return responseJson(
      { message: "Study changes could not be saved. Your draft remains here." },
      503,
    );
  }
}
