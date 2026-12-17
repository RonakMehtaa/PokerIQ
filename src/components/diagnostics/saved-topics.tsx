import Link from "next/link";
import {
  topicUrl,
  topics,
  type topicConfig,
} from "@/application/poker/diagnostics/opportunities";
import type { StudyReview } from "@/application/poker/diagnostics/model";
import { reportLink } from "@/components/statistics/report";

export function OpenSavedTopics({
  saved,
  older,
}: {
  saved: { review: StudyReview; config: ReturnType<typeof topicConfig> }[];
  older: StudyReview[];
}) {
  return (
    <section
      id="study-queue"
      className="scroll-mt-20 rounded-lg border border-border bg-card p-3.5"
    >
      <h2 className="text-base font-semibold">Saved study queue</h2>
      {!saved.length && (
        <p className="mt-2 text-sm text-muted-foreground">
          Save a topic or supporting hand to return to it here.
        </p>
      )}
      {saved.length > 0 && (
        <ul className="mt-1 divide-y divide-border">
          {saved.map(({ review, config }) => (
            <li
              key={review.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
            >
              <Link
                className={reportLink}
                prefetch={false}
                href={topicUrl(config.scope, config.finding)}
              >
                {topics[config.finding].title}
              </Link>
              <span className="text-xs text-muted-foreground">
                {review.status === "open" ? "Open" : "Completed"}
              </span>
            </li>
          ))}
        </ul>
      )}
      {older.length > 0 && (
        <Link
          href="/leak-analysis?view=diagnostics"
          className={reportLink + " mt-2 inline-block text-sm"}
        >
          Existing diagnostic collections and saved comparisons
        </Link>
      )}
    </section>
  );
}
