"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

type Counts = Record<string, number>;
type Summary = {
  categories: Counts;
  exportedAt: string;
  artifactCount: number;
  omissions: string[];
  preferences?: { theme?: "dark" | "light" };
  candidates: Counts;
};
type RestoreResult = {
  restored: number;
  duplicate: number;
  conflict: number;
  missing: number;
  invalid: number;
  issues: { category: string; id: string; result: string }[];
};
type Job = {
  id: string;
  state: "uploaded" | "preview" | "restoring" | "complete";
  size: number;
  created_at: string;
  next_chunk: number;
  chunk_count: number;
  summary: Partial<Summary>;
  results: RestoreResult;
};
type Prepared = {
  download: string;
  filename: string;
  size: number;
  manifest: { categories: Counts; omissions: string[] };
};
const endpoint = "/api/archives";
const button = buttonVariants("default", "min-h-11 disabled:opacity-50");
const secondary = buttonVariants("outline", "min-h-11 disabled:opacity-50");
const categories = {
  hands: "Hands",
  hand_revisions: "Hand revisions",
  sessions: "Sessions",
  tournaments: "Tournaments",
  tournament_entries: "Tournament entries",
  player_identities: "Players",
  source_artifacts: "Source files",
  source_records: "Source records",
  user_notes: "Notes",
};
const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KiB`
    : `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
async function request<T>(body?: Record<string, unknown>): Promise<T> {
  const response = await fetch(
    endpoint,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : undefined,
  );
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.message ?? "The request was interrupted.");
  return data as T;
}

function RecordCounts({ counts }: { counts: Counts }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {Object.entries(categories).map(([key, label]) => (
        <div key={key} className="rounded-md border border-border p-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-sm font-semibold tabular-nums">
            {counts[key] ?? 0}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function DataManagement() {
  const [originals, setOriginals] = useState(true);
  const [exported, setExported] = useState<Prepared | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [staged, setStaged] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [theme, setTheme] = useState(false);

  useEffect(() => {
    let disposed = false;
    void request<Job[]>()
      .then((value) => {
        if (!disposed) setJobs(value);
      })
      .catch(() => {
        if (!disposed) setError("Restore history is temporarily unavailable.");
      });
    return () => {
      disposed = true;
    };
  }, []);
  function selectJob(value: Job) {
    setJob(value);
    setJobs((previous) =>
      [value, ...previous.filter((item) => item.id !== value.id)].slice(0, 12),
    );
  }
  async function action(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError("");
    setMessage("");
    try {
      await work();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The operation was interrupted. Try again.",
      );
    } finally {
      setBusy("");
    }
  }
  function prepare() {
    setExported(null);
    void action("Preparing backup…", async () => {
      const theme =
        document.documentElement.dataset.theme === "light" ? "light" : "dark";
      setExported(
        await request<Prepared>({ action: "export", originals, theme }),
      );
      setMessage("Your backup is ready to download.");
    });
  }
  async function preview(id: string) {
    selectJob(await request<Job>({ action: "preview", id }));
    setMessage("Archive validated. Review the preview before restoring.");
  }
  function upload() {
    if (!file) return;
    const selected = file;
    void action("Uploading privately…", async () => {
      if (staged) {
        setBusy("Validating archive…");
        await preview(staged);
        return;
      }
      const started = await request<{ id: string; upload: string }>({
        action: "start",
        size: selected.size,
      });
      const answer = await fetch(started.upload, {
        method: "PUT",
        body: selected,
        headers: { "Content-Type": "application/zip", "x-upsert": "false" },
      });
      if (!answer.ok)
        throw new Error("The private upload did not complete. Try again.");
      setStaged(started.id);
      setBusy("Validating archive…");
      await preview(started.id);
    });
  }
  function restore() {
    if (!job) return;
    void action("Restoring records…", async () => {
      let current: Job = job!;
      do {
        current = await request<Job>({
          action: "step",
          id: current.id,
          expected: current.next_chunk,
        });
        selectJob(current);
      } while (current.state !== "complete");
      const preference = current.summary.preferences?.theme;
      if (theme && preference) {
        document.documentElement.dataset.theme = preference;
        try {
          localStorage.setItem("pokeriq-theme", preference);
        } catch {
          /* Theme remains active for this page. */
        }
      }
      setMessage("Restore finished. Review any skipped records below.");
    });
  }

  return (
    <section
      aria-labelledby="data-management"
      className="mt-6 max-w-3xl space-y-4"
    >
      <h2 id="data-management" className="text-xl font-semibold">
        Data Management
      </h2>
      {(busy || message) && (
        <p role="status" className="text-sm text-muted-foreground">
          {busy || message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Back up your data</h3>
        <p className="text-sm text-muted-foreground">
          The ZIP is unencrypted and may contain private poker histories and
          financial information. Keep it somewhere you trust.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={originals}
            onChange={(event) => setOriginals(event.target.checked)}
          />
          Include originals I’m authorized to back up
        </label>
        <button
          type="button"
          className={button}
          disabled={Boolean(busy)}
          onClick={prepare}
        >
          Prepare backup
        </button>
        {exported && (
          <div className="space-y-3">
            <RecordCounts counts={exported.manifest.categories} />
            <div className="flex flex-wrap items-center gap-2">
              <a
                className={button}
                href={exported.download}
                download={exported.filename}
              >
                Download backup
              </a>
              <a
                className={secondary}
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(JSON.stringify(exported.manifest, null, 2))
                }
                download="PokerIQ-backup-summary.json"
              >
                Download summary
              </a>
              <span className="text-sm text-muted-foreground">
                {size(exported.size)}
              </span>
            </div>
          </div>
        )}
      </Card>
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Restore a backup</h3>
        <p className="text-sm text-muted-foreground">
          Preview a PokerIQ ZIP up to 40 MiB. Restore adds supported records and
          skips existing records or conflicts without overwriting them.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="min-w-0 text-sm">
            Backup ZIP
            <input
              className="mt-1 block max-w-full rounded border border-border p-2"
              type="file"
              accept=".zip,application/zip"
              disabled={Boolean(busy)}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setStaged(null);
                setJob(null);
                setError("");
              }}
            />
          </label>
          <button
            className={secondary}
            type="button"
            disabled={!file || Boolean(busy)}
            onClick={upload}
          >
            {staged ? "Validate again" : "Validate archive"}
          </button>
        </div>
        {jobs.length > 0 && (
          <label className="grid gap-1 text-sm">
            Recent restores
            <select
              className="min-h-11 rounded border border-border bg-background px-2"
              disabled={Boolean(busy)}
              value={job?.id ?? ""}
              onChange={(event) => {
                setJob(
                  jobs.find((value) => value.id === event.target.value) ?? null,
                );
                setError("");
                setMessage("");
              }}
            >
              <option value="">Select a restore</option>
              {jobs.map((item) => (
                <option key={item.id} value={item.id}>
                  {new Date(item.created_at).toLocaleString()} ·{" "}
                  {item.state === "uploaded"
                    ? "Awaiting validation"
                    : item.state}
                </option>
              ))}
            </select>
          </label>
        )}
        {job?.state === "uploaded" && (
          <button
            type="button"
            className={secondary}
            disabled={Boolean(busy)}
            onClick={() =>
              void action("Validating archive…", () => preview(job.id))
            }
          >
            Resume validation
          </button>
        )}
        {job?.summary.categories && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {size(job.size)} · {job.summary.artifactCount ?? 0} original files
            </p>
            <RecordCounts counts={job.summary.categories} />
            {job.summary.candidates && (
              <p className="text-sm text-muted-foreground">
                Preview of matching hands, sessions, players, files and entries
                · {job.summary.candidates.new} new ·{" "}
                {job.summary.candidates.duplicate} matching ·{" "}
                {job.summary.candidates.conflict} possible conflicts ·{" "}
                {job.summary.candidates.unresolved} to check during restore
              </p>
            )}
            {job.summary.omissions?.map((text) => (
              <p key={text} className="text-xs text-muted-foreground">
                {text}
              </p>
            ))}
            {job.state !== "complete" && (
              <>
                {job.summary.preferences?.theme && (
                  <label className="flex gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={theme}
                      onChange={(event) => setTheme(event.target.checked)}
                    />
                    Restore backup theme on this device
                  </label>
                )}
                <button
                  type="button"
                  className={button}
                  disabled={Boolean(busy)}
                  onClick={restore}
                >
                  {job.state === "restoring"
                    ? "Resume restore"
                    : "Confirm restore"}
                </button>
              </>
            )}
            {job.state !== "preview" && (
              <>
                <label className="grid gap-1 text-sm">
                  Restore progress · {job.next_chunk} of {job.chunk_count}{" "}
                  groups
                  <progress
                    className="h-2 w-full"
                    max={Math.max(1, job.chunk_count)}
                    value={
                      job.state === "complete"
                        ? Math.max(1, job.chunk_count)
                        : job.next_chunk
                    }
                  />
                </label>
                <p className="text-sm">
                  {job.results.restored} restored · {job.results.duplicate}{" "}
                  duplicates · {job.results.conflict} conflicts ·{" "}
                  {job.results.missing} missing dependencies ·{" "}
                  {job.results.invalid} invalid
                </p>
                {job.results.issues.length > 0 && (
                  <details>
                    <summary className="cursor-pointer text-sm">
                      Skipped records
                    </summary>
                    <ul className="space-y-1 pt-1 text-xs text-muted-foreground">
                      {job.results.issues.map((item, i) => (
                        <li className="break-all" key={i}>
                          {item.category.replaceAll("_", " ")} · {item.id} ·{" "}
                          {item.result}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
            {job.state === "complete" && (
              <p className="text-sm text-muted-foreground">
                Statistics derivation is pending for new hands. Calculate them
                on the{" "}
                <Link className="text-primary underline" href="/statistics">
                  Statistics page
                </Link>
                .
              </p>
            )}
          </div>
        )}
      </Card>
      <Card className="space-y-3 p-4">
        <h3 className="font-semibold">Download CSV</h3>
        <p className="text-sm text-muted-foreground">
          CSV files are for inspection and analysis. Use the ZIP to restore
          data.
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            ["hands", "Hands"],
            ["cash-sessions", "Cash sessions"],
            ["tournament-sessions", "Tournament sessions"],
            ["financial-transactions", "Financial transactions"],
          ].map(([key, title]) => (
            <a className={secondary} key={key} href={endpoint + "?csv=" + key}>
              {title}
            </a>
          ))}
        </div>
      </Card>
    </section>
  );
}
