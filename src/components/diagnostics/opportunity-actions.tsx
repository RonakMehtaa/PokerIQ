"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { topicConfig } from "@/application/poker/diagnostics/opportunities";
import type { StudyReview } from "@/application/poker/diagnostics/model";
import { buttonVariants } from "@/components/ui/button";
import { diagnosticRequest } from "./study";

export function OpportunityAction({
  config,
  review,
  hand,
  attached,
}: {
  config?: ReturnType<typeof topicConfig>;
  review?: StudyReview;
  hand?: string;
  attached?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={buttonVariants("outline", "min-h-8")}
        disabled={busy || attached || (!review && !config)}
        onClick={async () => {
          setBusy(true);
          setMessage("");
          try {
            const topic =
              review ??
              (await diagnosticRequest({ action: "save_opportunity", config }));
            if (hand)
              await diagnosticRequest({
                action: "attach_opportunity",
                id: topic.id,
                hand,
              });
            setMessage(hand ? "Hand saved." : "Topic saved.");
            router.refresh();
          } catch (error) {
            setMessage(
              error instanceof Error
                ? error.message
                : "Study changes could not be saved.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy
          ? "Saving…"
          : attached
            ? "Hand saved"
            : hand
              ? "Save hand"
              : "Save topic"}
      </button>
      <span role="status" className="text-xs text-muted-foreground">
        {message}
      </span>
    </div>
  );
}

export function TopicNotes({ review }: { review: StudyReview }) {
  const [notes, setNotes] = useState(review.notes);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function save(status: StudyReview["status"]) {
    setBusy(true);
    setMessage("");
    try {
      await diagnosticRequest({
        action: "review",
        id: review.id,
        notes,
        status,
        collection: review.collection_id,
      });
      setMessage("Saved.");
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Notes could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <label className="grid gap-1 text-sm font-medium">
        Topic notes
        <textarea
          maxLength={4000}
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="rounded-md border border-border bg-background p-2 text-sm"
        />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          className={buttonVariants("outline", "min-h-9")}
          onClick={() => void save(review.status)}
        >
          Save notes
        </button>
        <button
          type="button"
          disabled={busy}
          className={buttonVariants("outline", "min-h-9")}
          onClick={() =>
            void save(review.status === "open" ? "reviewed" : "open")
          }
        >
          {review.status === "open" ? "Complete topic" : "Reopen topic"}
        </button>
        <span role="status" className="text-xs">
          {message}
        </span>
      </div>
    </div>
  );
}
