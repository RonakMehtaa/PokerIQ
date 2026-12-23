import type { Assessment, ReviewDecision } from "./assessment";

export type Topic =
  | "priority"
  | "price"
  | "scenario"
  | "similar"
  | "variance"
  | "street"
  | "unknown";

export function questionContext(question: string, previous?: ReviewDecision) {
  const text = question.toLowerCase();
  const street = /\b(preflop|flop|turn|river)\b/i.exec(text)?.[1];
  const topic: Topic = /similar|historical|played before|my stats/.test(text)
    ? "similar"
    : /variance|unlucky|runout|outcome/.test(text)
      ? "variance"
      : /range|sensitive|expected value|\bev\b|scenario/.test(text)
        ? "scenario"
        : /equity|odds|price|break.even/.test(text)
          ? "price"
          : /mistake|biggest|priority|review point/.test(text)
            ? "priority"
            : street || (previous && /there|instead|different|why/.test(text))
              ? "street"
              : "unknown";
  return {
    street:
      street ??
      (topic === "price" || topic === "scenario" || topic === "street"
        ? previous?.street
        : undefined),
    topic,
  };
}

export function decisionFor(
  assessment: Assessment,
  context: ReturnType<typeof questionContext>,
) {
  const street = assessment.timeline.find(
    (row) => row.street === context.street,
  );
  const candidates =
    street?.decisions ?? assessment.timeline.flatMap((row) => row.decisions);
  if (context.street && !street) return null;
  if (context.topic === "price" || context.topic === "scenario")
    return (
      candidates.findLast(
        (item) => item.evidence === "verified" && (item.call ?? 0n) > 0n,
      ) ?? null
    );
  return (
    (street
      ? (assessment.points.find((item) => item.street === street.street) ??
        street.decisions.at(-1))
      : assessment.points[0]) ?? null
  );
}
