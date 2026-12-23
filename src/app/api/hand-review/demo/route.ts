import { library } from "@/application/poker/library/http";
import { ImportError } from "@/application/poker/imports/model";
import {
  demoEvidence,
  demoLessons,
  demoModel,
  geminiDemo,
  ReviewProviderError,
} from "@/application/poker/hand-review/demo";

export const maxDuration = 15;
const counters = new Map<
  string,
  { requests: number; last: number; lesson: string | null }
>();
let day = "";

export async function POST(request: Request) {
  try {
    const { owner } = await library("POST", request.headers.get("origin"));
    // No body, user prompt, hand ID, cookies or imported content enters the provider call.
    if (request.headers.get("x-pokeriq-demo-consent") !== "synthetic-only")
      return Response.json(
        { error: "Explicit consent is required for the synthetic demo." },
        { status: 400 },
      );
    const key = process.env.POKERIQ_GEMINI_API_KEY?.trim();
    const model = process.env.POKERIQ_REVIEW_MODEL || demoModel;
    if (
      process.env.POKERIQ_REVIEW_PROVIDER !== "gemini" ||
      !key ||
      model !== demoModel
    )
      return Response.json(
        {
          error:
            "Gemini is unavailable. Private hand review and chat are available.",
        },
        { status: 503 },
      );

    const now = Date.now();
    const utcDay = new Date(now).toISOString().slice(0, 10);
    if (day !== utcDay) {
      counters.clear();
      day = utcDay;
    }
    const budget = Number(process.env.POKERIQ_REVIEW_DAILY_LIMIT ?? "3");
    const limit =
      Number.isInteger(budget) && budget >= 0 && budget <= 20 ? budget : 3;
    const entry = counters.get(owner) ?? { requests: 0, last: 0, lesson: null };
    if (entry.lesson && limit > 0)
      return Response.json({
        lesson: entry.lesson,
        evidence: demoEvidence(),
        model,
      });
    if (
      entry.requests >= limit ||
      now - entry.last < 15_000 ||
      (!counters.has(owner) && counters.size >= 1000)
    )
      return Response.json(
        {
          error:
            "The synthetic demo request limit was reached. Try again later.",
        },
        { status: 429 },
      );
    entry.requests++;
    entry.last = now;
    counters.set(owner, entry);
    const lesson = await geminiDemo(key, model).lesson();
    entry.lesson = demoLessons[lesson];
    return Response.json({
      lesson: entry.lesson,
      evidence: demoEvidence(),
      model,
    });
  } catch (error) {
    const status =
      error instanceof ImportError
        ? error.status
        : error instanceof ReviewProviderError && error.quota
          ? 429
          : 503;
    const message =
      error instanceof ImportError || error instanceof ReviewProviderError
        ? error.message
        : "Gemini is unavailable. Private hand review and chat are available.";
    return Response.json({ error: message }, { status });
  }
}
