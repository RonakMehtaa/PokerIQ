import { callValue, potOdds } from "@/domain/poker/math/decision";
import { fraction } from "@/domain/poker/statistics/model";
import { decimal } from "@/application/poker/statistics/format";

export const demoModel = "gemini-3.5-flash-lite";
export const demoLessons = {
  compare:
    "Compare a plausible value-heavy range with a wider range. The call changes sign if the resulting pot share crosses the verified break-even point.",
  missing:
    "The opponent’s actual range is unknown. A recorded result would describe one outcome. Test alternate range assumptions before judging the call.",
} as const;
type Lesson = keyof typeof demoLessons;

export function demoEvidence() {
  const pot = 150n;
  const call = 75n;
  const share = potOdds(pot, call)!.required;
  return {
    pot: String(pot),
    call: String(call),
    required: decimal(share, 2, 100n) + "%",
    equityCases: [20n, 40n].map((assumption) => ({
      share: String(assumption) + "%",
      ev: decimal(
        callValue(pot, call, fraction(assumption, 100n))!.incremental,
        2,
      ),
    })),
  };
}

export interface ReviewDemoProvider {
  lesson(): Promise<Lesson>;
}

export class ReviewProviderError extends Error {
  constructor(readonly quota = false) {
    super(
      quota
        ? "The AI provider quota was reached."
        : "The AI provider is unavailable.",
    );
  }
}

const toolName = "verified_river_math";
const declaration = {
  name: toolName,
  description:
    "Retrieve verified pot odds and terminal call EV for the built-in synthetic river study.",
  parameters: { type: "OBJECT", properties: {} },
};
type Part = {
  text?: unknown;
  thought?: boolean;
  functionCall?: { name?: unknown; args?: unknown; id?: string };
};

export function geminiDemo(
  apiKey: string,
  model: typeof demoModel,
  send: typeof fetch = fetch,
): ReviewDemoProvider {
  return {
    async lesson() {
      const signal = AbortSignal.timeout(11_000);
      async function generate(contents: unknown[], final: boolean) {
        const result = await send(
          "https://generativelanguage.googleapis.com/v1beta/models/" +
            model +
            ":generateContent",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-goog-api-key": apiKey,
            },
            redirect: "error",
            cache: "no-store",
            body: JSON.stringify({
              contents,
              tools: [{ functionDeclarations: [declaration] }],
              toolConfig: {
                functionCallingConfig: final
                  ? { mode: "NONE" }
                  : { mode: "ANY", allowedFunctionNames: [toolName] },
              },
              generationConfig: {
                maxOutputTokens: 170,
                thinkingConfig: { thinkingLevel: "MINIMAL" },
                ...(final
                  ? {
                      responseMimeType: "application/json",
                      responseSchema: {
                        type: "OBJECT",
                        required: ["lesson"],
                        properties: {
                          lesson: {
                            type: "STRING",
                            enum: ["compare", "missing"],
                          },
                        },
                      },
                    }
                  : {}),
              },
            }),
            signal,
          },
        );
        if (!result.ok) throw new ReviewProviderError(result.status === 429);
        const data = await result.json();
        const parts = data?.candidates?.[0]?.content?.parts;
        if (
          !Array.isArray(parts) ||
          parts.length > 5 ||
          !parts.every((part) => part && typeof part === "object")
        )
          throw new ReviewProviderError();
        return parts as Part[];
      }
      const initial = {
        role: "user",
        parts: [
          {
            text: "PokerIQ synthetic example. A heads-up river caller faces an all-in, with an unknown opponent range. Call verified_river_math for the price and two hypothetical pot-share scenarios. Then select lesson compare if the two EVs have different signs, or missing if the math cannot distinguish the scenarios. Return only the requested lesson key.",
          },
        ],
      };
      const first = await generate([initial], false);
      const calls = first.flatMap((part) =>
        part.functionCall ? [part.functionCall] : [],
      );
      const call = calls[0];
      if (
        calls.length !== 1 ||
        call.name !== toolName ||
        (call.args !== undefined &&
          (!call.args ||
            typeof call.args !== "object" ||
            Array.isArray(call.args) ||
            Object.keys(call.args).length !== 0))
      )
        throw new ReviewProviderError();
      const content = await generate(
        [
          initial,
          { role: "model", parts: first },
          {
            role: "user",
            parts: [
              {
                functionResponse: {
                  name: toolName,
                  ...(call.id ? { id: call.id } : {}),
                  response: demoEvidence(),
                },
              },
            ],
          },
        ],
        true,
      );
      const answer = content
        .filter((part) => !part.thought)
        .map((part) => part.text)
        .join("");
      if (answer.length > 100 || content.some((part) => part.functionCall))
        throw new ReviewProviderError();
      // The figures are deterministic. For this fixture the two signs differ.
      // Reject contradictory or free-form output before returning a lesson.
      const parsed: unknown = JSON.parse(answer);
      if (
        !parsed ||
        typeof parsed !== "object" ||
        Object.keys(parsed).length !== 1 ||
        !("lesson" in parsed) ||
        parsed.lesson !== "compare"
      )
        throw new ReviewProviderError();
      return parsed.lesson;
    },
  };
}
