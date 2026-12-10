"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { studyTags } from "@/application/poker/replay/queue";
import type { ReplayState } from "@/domain/poker/replay";

export type StudyNote = {
  revision_id: string;
  street: string | null;
  event_sequence: number | null;
  body: string;
};
const field = "min-h-11 rounded border border-border bg-background p-2 text-sm";
export function StudyPanel({
  hand,
  revision,
  current,
  state,
  body,
  tags,
  notes,
  reviewed,
  next,
  advanceSame,
  revisionLinks,
}: {
  hand: string;
  revision: string;
  current: string;
  state: ReplayState;
  body: string;
  tags: string[];
  notes: StudyNote[];
  reviewed: boolean;
  next?: string;
  advanceSame?: boolean;
  revisionLinks: { id: string; label: string; href: string }[];
}) {
  const router = useRouter();
  const [note, setNote] = useState(body);
  const [tagList, setTagList] = useState(tags);
  const [custom, setCustom] = useState("");
  const [scope, setScope] = useState<"street" | "event">("street");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState("");
  const [pending, setPending] = useState(false);
  const [isReviewed, setReviewed] = useState(reviewed);
  const currentSequence = state.event?.sequence;
  const key =
    scope === "event" ? "action-" + currentSequence : "street-" + state.street;
  const observation = notes.find(
    (n) =>
      n.revision_id === revision &&
      (scope === "event"
        ? n.event_sequence === currentSequence
        : n.street === state.street),
  );
  const text = drafts[key] ?? observation?.body ?? "";
  function toggle(tag: string) {
    if (tagList.includes(tag)) setTagList(tagList.filter((t) => t !== tag));
    else if (tagList.length < 16) setTagList([...tagList, tag]);
  }
  async function save(payload: Record<string, unknown>, advance = false) {
    if (pending) return;
    setPending(true);
    setFeedback("");
    try {
      const response = await fetch("/api/hand-study", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hand, revision, ...payload }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message);
      setFeedback(
        payload.action === "review"
          ? payload.reviewed
            ? "Marked reviewed."
            : "Marked unreviewed."
          : "Saved.",
      );
      if (payload.action === "review") setReviewed(payload.reviewed === true);
      if (advance && next) {
        if (advanceSame) window.location.assign(next);
        else router.push(next);
      } else router.refresh();
    } catch (error) {
      setFeedback(
        error instanceof Error
          ? error.message
          : "Your study changes could not be saved.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-3"
      aria-label="Study notes"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Study notes</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending}
            className={buttonVariants("outline", "min-h-11")}
            onClick={() =>
              void save({ action: "review", reviewed: !isReviewed })
            }
          >
            {isReviewed ? "Mark unreviewed" : "Mark reviewed"}
          </button>
          {next && (
            <button
              type="button"
              disabled={pending}
              className={buttonVariants("default", "min-h-11")}
              onClick={() =>
                void save({ action: "review", reviewed: true }, true)
              }
            >
              Mark reviewed and advance
            </button>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {isReviewed ? "Reviewed" : "Unreviewed"} ·{" "}
        {revision === current ? "Current revision" : "Older revision"} · Review
        status follows the selected revision.
      </p>
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ action: "hand", note, tags: tagList });
        }}
      >
        <label className="grid gap-1 text-sm">
          Whole-hand notes
          <textarea
            className={field}
            rows={3}
            maxLength={4000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-1.5" aria-label="Study tags">
          {[...new Set([...studyTags, ...tagList])].map((tag) => (
            <button
              type="button"
              key={tag}
              aria-pressed={tagList.includes(tag)}
              className={buttonVariants(
                tagList.includes(tag) ? "default" : "outline",
                "min-h-11 text-xs",
              )}
              onClick={() => toggle(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">
            Custom tag
            <input
              className={field}
              maxLength={32}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
          </label>
          <button
            type="button"
            className={buttonVariants("outline", "min-h-11")}
            disabled={!custom.trim() || tagList.length >= 16}
            onClick={() => {
              const value = custom.trim();
              if (!tagList.includes(value)) toggle(value);
              setCustom("");
            }}
          >
            Add tag
          </button>
          <button
            type="submit"
            disabled={pending}
            className={buttonVariants("default", "min-h-11")}
          >
            Save hand notes and tags
          </button>
        </div>
      </form>
      <form
        className="grid gap-2 border-t border-border pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          void save({
            action: "observation",
            note: text,
            ...(scope === "street"
              ? { street: state.street }
              : { sequence: currentSequence }),
          });
        }}
      >
        <label className="grid max-w-sm gap-1 text-sm">
          Observation applies to
          <select
            className={field}
            value={scope}
            onChange={(e) =>
              setScope(e.target.value === "event" ? "event" : "street")
            }
          >
            <option value="street">Street · {state.street}</option>
            <option value="event" disabled={currentSequence === undefined}>
              Recorded action
              {currentSequence === undefined
                ? " unavailable"
                : " #" + currentSequence}
            </option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Observation
          <textarea
            className={field}
            rows={2}
            maxLength={4000}
            value={text}
            onChange={(e) => setDrafts({ ...drafts, [key]: e.target.value })}
          />
        </label>
        <button
          type="submit"
          className={buttonVariants("outline", "min-h-11 justify-self-start")}
          disabled={
            pending || (scope === "event" && currentSequence === undefined)
          }
        >
          Save observation
        </button>
      </form>
      <p role="status" className="text-sm text-muted-foreground">
        {feedback}
      </p>
      {notes.length > 0 && (
        <details className="border-t border-border pt-2 text-sm">
          <summary className="min-h-11 cursor-pointer py-2">
            Recorded observations ({notes.length})
          </summary>
          <ul className="space-y-2">
            {notes.map((n) => {
              const link = revisionLinks.find((r) => r.id === n.revision_id);
              return (
                <li
                  key={n.revision_id + "/" + (n.street ?? n.event_sequence)}
                  className="rounded border border-border p-2"
                >
                  <p className="text-xs text-muted-foreground">
                    {n.street ?? "Action #" + n.event_sequence}
                    {n.revision_id === current ? "" : " · Older revision"}
                    {link && (
                      <>
                        {" "}
                        ·{" "}
                        <Link
                          className="text-primary underline"
                          href={link.href}
                        >
                          {link.label}
                        </Link>
                      </>
                    )}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{n.body}</p>
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}
