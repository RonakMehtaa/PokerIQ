"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Upload, X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { ComponentPropsWithoutRef } from "react";
import { Card } from "@/components/ui/card";
import {
  importLimits,
  safeFileName,
  type BatchDetail,
  type BatchSummary,
  type FileManifest,
  type FileSummary,
} from "@/application/poker/imports/model";
import { cn } from "@/lib/utils";

function Button({
  variant,
  size,
  className,
  ...props
}: ComponentPropsWithoutRef<"button"> & {
  variant?: "outline" | "ghost";
  size?: "sm";
}) {
  return (
    <button
      {...props}
      className={buttonVariants(
        variant === "ghost" ? undefined : variant,
        cn(
          variant === "ghost" &&
            "bg-transparent text-foreground hover:bg-accent",
          size === "sm" && "min-h-8 px-2.5 text-xs",
          "disabled:pointer-events-none disabled:opacity-50",
          className,
        ),
      )}
    />
  );
}

const endpoint = "/api/hand-imports";
const labels = {
  pending: "Waiting for files",
  processing: "In progress",
  complete: "Completed",
  complete_with_issues: "Completed with issues",
  failed: "Failed",
};
const fileIssues: Record<string, string> = {
  invalid_utf8: "This file is not valid UTF-8.",
  binary_input: "Compressed and binary files are unsupported.",
  empty_input: "This file contains no hand history records.",
  record_count_limit: "This file exceeds 100 hand records.",
};
const formatLabels: Record<string, string> = {
  "pokeriq-interchange": "PokerIQ interchange",
  "pokercraft-nlhe": "PokerCraft NLHE",
  Mixed: "Mixed formats",
  Unknown: "Unrecognized format",
};

const sizeLabel = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
    : `${Math.max(1, Math.ceil(bytes / 1024))} KiB`;
const dateLabel = (time: string) =>
  new Date(time).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, cache: "no-store" });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(
      typeof error?.message === "string"
        ? error.message
        : "The import request could not be completed.",
    );
  }
  return response.json() as Promise<T>;
}

async function manifest(file: File): Promise<FileManifest> {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return {
    name: safeFileName(file.name),
    size: file.size,
    sha256: Array.from(new Uint8Array(hash), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join(""),
  };
}

function totals(files: FileSummary[]) {
  return files.reduce(
    (sum, file) => ({
      detected: sum.detected + file.detected,
      processed: sum.processed + file.processed,
      imported: sum.imported + file.counts.accepted + file.counts.partial,
      duplicate: sum.duplicate + file.counts.duplicate,
      conflict: sum.conflict + file.counts.conflict,
      partial: sum.partial + file.counts.partial,
      rejected: sum.rejected + file.counts.rejected,
      unsupported: sum.unsupported + file.counts.unsupported,
      failedFiles: sum.failedFiles + Number(file.status === "failed"),
      processedFiles:
        sum.processedFiles +
        Number(file.status === "complete" || file.status === "failed"),
    }),
    {
      detected: 0,
      processed: 0,
      imported: 0,
      duplicate: 0,
      conflict: 0,
      partial: 0,
      rejected: 0,
      unsupported: 0,
      failedFiles: 0,
      processedFiles: 0,
    },
  );
}

export function ImportWorkspace() {
  const input = useRef<HTMLInputElement>(null);
  const requestId = useRef<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [attested, setAttested] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [history, setHistory] = useState<BatchSummary[] | null>(null);
  const [active, setActive] = useState<BatchSummary | null>(null);
  const [detail, setDetail] = useState<BatchDetail | null>(null);

  useEffect(() => {
    let alive = true;
    request<BatchSummary[]>(endpoint)
      .then((items) => {
        if (alive) setHistory(items);
      })
      .catch((failure: Error) => {
        if (alive) setHistoryError(failure.message);
      });
    return () => {
      alive = false;
    };
  }, []);

  function choose(list: FileList | null) {
    if (!list?.length || busy) return;
    const selected = Array.from(list);
    try {
      if (selected.length > importLimits.files)
        throw new Error("Choose up to four files at a time.");
      for (const file of selected) {
        safeFileName(file.name);
        if (file.size === 0 || file.size > importLimits.fileBytes)
          throw new Error("Each file must be between 1 byte and 1 MiB.");
      }
      setFiles(selected);
      requestId.current = null;
      setError("");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The selected files are invalid.",
      );
    }
  }

  async function run(previous?: BatchSummary) {
    setBusy(true);
    setError("");
    setDetail(null);
    let batch = previous;
    try {
      const selected = await Promise.all(
        files.map(async (file) => ({ file, manifest: await manifest(file) })),
      );
      if (!batch) {
        requestId.current ??= crypto.randomUUID();
        batch = await request<BatchSummary>(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: requestId.current,
            attested,
            files: selected.map((item) => item.manifest),
          }),
        });
      }
      const path = endpoint + "/" + batch.id;
      setActive(batch);
      for (const pending of batch.files.filter(
        (file) => file.status === "pending",
      )) {
        const matching = selected.find(
          (item) =>
            item.manifest.sha256 === pending.sha256 &&
            item.manifest.size === pending.size,
        );
        if (!matching) continue;
        batch = await request<BatchSummary>(path + "?file=" + pending.index, {
          method: "PUT",
          headers: { "Content-Type": "text/plain" },
          body: matching.file,
        });
        setActive(batch);
      }
      // Each response commits its checkpoint. Reloading or closing the tab stops
      // future requests, and the history row can continue from the saved offset.
      while (batch.files.some((file) => file.status === "processing")) {
        batch = await request<BatchSummary>(path, { method: "POST" });
        setActive(batch);
      }
      if (batch.files.some((file) => file.status === "pending"))
        setError(
          "Select the original missing files above, then choose Resume.",
        );
      else {
        requestId.current = null;
        setFiles([]);
        setAttested(false);
      }
      const completed = await request<BatchDetail>(path);
      setDetail(completed);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The import was interrupted. Resume it from import history.",
      );
    } finally {
      if (batch) {
        setHistory((items) =>
          [
            batch!,
            ...(items ?? []).filter((item) => item.id !== batch!.id),
          ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      }
      setBusy(false);
    }
  }

  async function inspect(batch: BatchSummary) {
    try {
      setDetail(await request<BatchDetail>(endpoint + "/" + batch.id));
      setHistoryError("");
    } catch (failure) {
      setHistoryError(
        failure instanceof Error
          ? failure.message
          : "Import details are unavailable.",
      );
    }
  }

  const counts = active ? totals(active.files) : null;
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Import Data</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Upload completed hands for private, post-session study.
        </p>
      </header>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <Card className="min-w-0 space-y-4 p-5">
          <h2 className="text-base font-semibold">Hand history files</h2>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              choose(event.dataTransfer.files);
            }}
            className={cn(
              "grid justify-items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center",
              dragging
                ? "border-primary bg-primary/10"
                : "border-border bg-muted/25",
            )}
          >
            <Upload size={22} className="text-primary" aria-hidden="true" />
            <p className="text-sm font-medium">Drag and drop .txt files here</p>
            <input
              ref={input}
              type="file"
              multiple
              accept=".txt,text/plain"
              className="sr-only"
              tabIndex={-1}
              aria-label="Hand history files"
              onChange={(event) => {
                choose(event.currentTarget.files);
                event.currentTarget.value = "";
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => input.current?.click()}
              disabled={busy}
            >
              Browse files
            </Button>
          </div>
          {files.length > 0 && (
            <ul
              aria-label="Selected files"
              className="divide-y divide-border rounded-md border border-border text-sm"
            >
              {files.map((file, index) => (
                <li
                  key={file.name + index}
                  className="flex min-w-0 items-center gap-2 px-3 py-2"
                >
                  <FileText
                    size={15}
                    className="shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 break-all">{file.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {sizeLabel(file.size)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    disabled={busy}
                    className="rounded p-1 hover:bg-muted"
                    onClick={() => {
                      requestId.current = null;
                      setFiles(
                        files.filter((_, candidate) => candidate !== index),
                      );
                    }}
                  >
                    <X size={15} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={attested}
              disabled={busy}
              onChange={(event) => setAttested(event.target.checked)}
              className="mt-1 accent-primary"
            />
            <span>
              I confirm these are my own completed hands and I’m authorized to
              upload the files for private study.
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={() => void run()}
              disabled={busy || files.length === 0 || !attested}
            >
              {busy ? "Processing…" : "Import files"}
            </Button>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        </Card>
        <Card className="min-w-0 space-y-3 p-5">
          <h2 className="text-base font-semibold">Supported files</h2>
          <p className="text-sm text-muted-foreground">
            PokerIQ interchange and supported PokerCraft No-Limit Hold’em cash
            and tournament text.
          </p>
          <p className="text-sm text-muted-foreground">
            UTF-8 .txt files only. Up to 4 files, 1 MiB and 100 hands per file,
            with a 4 MiB batch limit.
          </p>
          {active && counts && (
            <div
              role="status"
              className="space-y-2 border-t border-border pt-3"
            >
              <p
                className={cn(
                  "text-sm font-medium",
                  active.status === "failed"
                    ? "text-destructive"
                    : active.status === "complete_with_issues"
                      ? "text-amber-600 dark:text-amber-400"
                      : "",
                )}
              >
                {labels[active.status]}
              </p>
              <progress
                className="w-full accent-primary"
                aria-label="Import progress"
                value={counts.processed}
                max={Math.max(1, counts.detected)}
              />
              <p className="text-xs text-muted-foreground tabular-nums">
                {counts.processedFiles}/{active.files.length} files processed ·{" "}
                {counts.processed}/{counts.detected} hands checked
              </p>
            </div>
          )}
        </Card>
      </div>
      {detail && <ImportDetail batch={detail} />}
      <Card className="overflow-hidden">
        <div className="px-5 py-4">
          <h2 className="text-base font-semibold">Import history</h2>
        </div>
        {historyError && (
          <p role="alert" className="px-5 pb-4 text-sm text-destructive">
            {historyError}
          </p>
        )}
        {!historyError && history === null && (
          <p className="px-5 pb-4 text-sm text-muted-foreground">
            Loading import history…
          </p>
        )}
        {history?.length === 0 && (
          <p className="px-5 pb-4 text-sm text-muted-foreground">
            No imports yet.
          </p>
        )}
        {Boolean(history?.length) && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-y border-border bg-muted/30 text-xs text-muted-foreground">
                <tr>
                  {[
                    "Import date",
                    "File",
                    "Format",
                    "Status",
                    "Hands",
                    "Imported",
                    "Duplicates",
                    "Issues",
                    "",
                  ].map((heading) => (
                    <th
                      key={heading}
                      scope="col"
                      className="px-4 py-2 font-medium"
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history?.flatMap((batch) =>
                  batch.files.map((file) => (
                    <tr key={file.id} className="align-middle tabular-nums">
                      <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">
                        {dateLabel(batch.createdAt)}
                      </td>
                      <td className="max-w-56 break-all px-4 py-2 font-medium">
                        {file.name}
                      </td>
                      <td className="px-4 py-2">
                        {file.format
                          ? (formatLabels[file.format] ?? file.format)
                          : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2">
                        {file.duplicateFile ? "Duplicate file · " : ""}
                        {labels[file.status]}
                      </td>
                      <td className="px-4 py-2">{file.detected}</td>
                      <td className="px-4 py-2">
                        {file.counts.accepted + file.counts.partial}
                      </td>
                      <td className="px-4 py-2">{file.counts.duplicate}</td>
                      <td className="px-4 py-2">
                        {file.counts.partial +
                          file.counts.conflict +
                          file.counts.rejected +
                          file.counts.unsupported +
                          Number(file.status === "failed")}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void inspect(batch)}
                        >
                          Details
                        </Button>
                        {(file.status === "pending" ||
                          file.status === "processing") && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void run(batch)}
                          >
                            Resume
                          </Button>
                        )}
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function ImportDetail({ batch }: { batch: BatchDetail }) {
  const count = totals(batch.files);
  const metrics = [
    ["Detected", count.detected],
    ["Imported", count.imported],
    ["Duplicates skipped", count.duplicate],
    ["Conflicts", count.conflict],
    ["Partial", count.partial],
    ["Invalid", count.rejected],
    ["Unsupported", count.unsupported],
    ["Failed files", count.failedFiles],
  ] as const;
  return (
    <Card className="space-y-4 p-5" aria-label="Import summary">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Import summary</h2>
        <p className="text-sm text-muted-foreground">
          {labels[batch.status]} · {dateLabel(batch.createdAt)}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {metrics.map(([label, value]) => (
          <div
            key={label}
            className="rounded-md border border-border px-3 py-2"
          >
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {batch.files.map((file) => (
        <section
          key={file.id}
          className="rounded-md border border-border px-3 py-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="min-w-0 break-all text-sm font-medium">
              {file.name}
            </h3>
            {file.artifactId && (
              <a
                className="text-xs text-primary underline underline-offset-4"
                href={endpoint + "/artifacts/" + file.artifactId}
              >
                Download original
              </a>
            )}
          </div>
          {file.issue && (
            <p className="mt-2 text-sm text-destructive">
              {fileIssues[file.issue] ?? "This file could not be processed."}
            </p>
          )}
          {(batch.diagnostics[file.id] ?? []).map((record) => (
            <details
              key={record.index}
              className="mt-2 rounded border border-border px-3 py-2 text-sm"
            >
              <summary className="cursor-pointer">
                Hand record {record.index + 1} · {record.status}
                {record.byteFrom !== null
                  ? ` · bytes ${record.byteFrom}–${record.byteTo}`
                  : ""}
              </summary>
              <ul className="my-2 space-y-2">
                {record.issues.map((issue, index) => (
                  <li
                    key={issue.code + index}
                    className="break-words text-sm text-muted-foreground"
                  >
                    <code className="mr-2 text-xs text-foreground">
                      {issue.code}
                    </code>
                    {issue.message}
                    <span className="ml-2 text-xs">({issue.path})</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      ))}
    </Card>
  );
}
