"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Notes, Field, Select, Tap, primary } from "@/components/live/controls";
import { liveTags } from "@/application/poker/live/model";

export async function handRequest(body: object) {
  const r = await fetch("/api/hand-library", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message ?? "The request could not be saved.");
  return data;
}
export function HandControls({
  id,
  revision,
  note,
  tags,
  session,
  choices,
  conflict,
  disabled,
}: {
  id: string;
  revision: string;
  note: string;
  tags: string[];
  session: string | null;
  choices: { id: string; label: string }[];
  conflict?: string;
  disabled: boolean;
}) {
  const [body, setBody] = useState(note);
  const [labels, setLabels] = useState(tags);
  const [tag, setTag] = useState("");
  const [target, setTarget] = useState(session ?? "");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  async function run(action: string, params: object) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await handRequest({ id, expected: revision, action, ...params });
      if (action === "delete") {
        router.replace("/hand-history");
        return;
      }
      setNotice("Saved.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-primary">
          {notice}
        </p>
      )}
      {conflict && !disabled && (
        <Card className="flex flex-wrap gap-2 p-3">
          <Tap
            className={primary}
            disabled={busy}
            onClick={() => void run("accept", { source: conflict })}
          >
            Accept validated alternative
          </Tap>
          <Tap
            disabled={busy}
            onClick={() => void run("keep", { source: conflict })}
          >
            Retain current revision
          </Tap>
        </Card>
      )}
      <Card className="space-y-3 p-3">
        <h2 className="font-semibold">Personal notes and tags</h2>
        <Notes value={body} onChange={setBody} />
        <div className="flex flex-wrap gap-1">
          {[...new Set([...liveTags, ...labels])].map((t) => (
            <Tap
              key={t}
              selected={labels.includes(t)}
              disabled={labels.length >= 16 && !labels.includes(t)}
              onClick={() =>
                setLabels(
                  labels.includes(t)
                    ? labels.filter((x) => x !== t)
                    : [...labels, t],
                )
              }
            >
              {t}
            </Tap>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <Field
            label="Custom tag"
            value={tag}
            maxLength={32}
            onChange={(e) => setTag(e.target.value)}
          />
          <Tap
            disabled={!tag.trim() || labels.length >= 16}
            onClick={() => {
              setLabels([...new Set([...labels, tag.trim()])]);
              setTag("");
            }}
          >
            Add
          </Tap>
        </div>
        <Tap
          disabled={busy}
          className={primary}
          onClick={() => void run("note", { note: body, tags: labels })}
        >
          Save notes and tags
        </Tap>
      </Card>
      {!disabled && (
        <Card className="space-y-3 p-3">
          <h2 className="font-semibold">Session assignment</h2>
          <Select
            label="Session"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">Unassigned</option>
            {choices.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </Select>
          <Tap
            disabled={busy}
            onClick={() => void run("session", { session: target || null })}
          >
            Save assignment
          </Tap>
        </Card>
      )}
      {!disabled && (
        <Card className="p-3">
          <details>
            <summary className="cursor-pointer py-2 font-medium text-destructive">
              Delete hand
            </summary>
            <div className="space-y-2">
              <p className="text-sm">
                Permanently deletes this hand, its revisions and notes. Original
                import files remain available.
              </p>
              <Field
                label="Type DELETE to confirm"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
              />
              <Tap
                disabled={busy || confirmation !== "DELETE"}
                onClick={() => void run("delete", { confirm: confirmation })}
              >
                Permanently delete
              </Tap>
            </div>
          </details>
        </Card>
      )}
    </div>
  );
}
