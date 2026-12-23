"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { amountText } from "@/components/library/display";
import { bb100 } from "@/application/poker/finance/report";
import { ProfitChart } from "@/components/finance/chart";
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
  type FileDiagnostic,
  type RecoveryPreview,
} from "@/application/poker/imports/model";
import { uploadOriginal, type UploadHandle } from "./storage-upload";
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
  record_count_limit: `This file exceeds ${importLimits.recordsPerFile.toLocaleString("en-US")} hand records.`,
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

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...options, cache: "no-store" });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new RequestError(
      typeof error?.message === "string"
        ? error.message
        : "The import request could not be completed.",
      response.status,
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

export function ImportWorkspace({ batchId }: { batchId?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const requestId = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const [stage, setStage] = useState("");
  const [uploaded, setUploaded] = useState(0);
  const [uploadSize, setUploadSize] = useState(0);
  const [derivation, setDerivation] = useState(0);
  const [elapsed, setElapsed] = useState(0);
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

  useEffect(() => {
    if (!batchId) return;
    let alive = true;
    request<BatchDetail>(endpoint + "/" + batchId)
      .then((value) => {
        if (alive) setDetail(value);
      })
      .catch((failure: Error) => {
        if (alive) setHistoryError(failure.message);
      });
    return () => {
      alive = false;
    };
  }, [batchId]);

  useEffect(() => {
    if (!busy) return;
    const start = performance.now();
    const timer = setInterval(
      () => setElapsed(Math.floor((performance.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [busy]);

  function choose(list: FileList | null) {
    if (!list?.length || busy) return;
    const selected = Array.from(list);
    try {
      if (selected.length > importLimits.files)
        throw new Error(`Choose up to ${importLimits.files} files at a time.`);
      for (const file of selected) {
        if (!/\.zip$/i.test(file.name)) safeFileName(file.name);
        if (file.size === 0 || file.size > importLimits.fileBytes)
          throw new Error(
            `Each file must be between 1 byte and ${sizeLabel(importLimits.fileBytes)}.`,
          );
      }
      if (
        selected.reduce((sum, file) => sum + file.size, 0) >
        importLimits.batchBytes
      )
        throw new Error(
          `Choose at most ${sizeLabel(importLimits.batchBytes)} per batch.`,
        );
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
    const task = new AbortController();
    controller.current = task;
    setElapsed(0);
    setDerivation(0);
    setStage("Preparing files");
    setBusy(true);
    setError("");
    setDetail(null);
    let batch = previous;
    try {
      const selected: { file: File; manifest: FileManifest }[] = [];
      let expanded = 0;
      let fromZip = 0;
      for (const file of files) {
        task.signal.throwIfAborted();
        const zip = /\.zip$/i.test(file.name);
        const entries = zip
          ? await (
              await import("./zip-files")
            ).unpackHistories(file, task.signal)
          : [file];
        for (const entry of entries) {
          expanded += entry.size;
          if (zip) fromZip += entry.size;
          if (
            selected.length >= importLimits.files ||
            expanded > importLimits.batchBytes ||
            fromZip > importLimits.expandedZipBytes
          )
            throw new Error(
              "The expanded text files exceed the import batch limits.",
            );
          selected.push({ file: entry, manifest: await manifest(entry) });
        }
      }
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
        task.signal.throwIfAborted();
        const selector = "?file=" + pending.index;
        try {
          batch = await request<BatchSummary>(
            path + selector + "&action=verify",
            { method: "POST" },
          );
        } catch (failure) {
          if (!(failure instanceof RequestError && failure.status === 404))
            throw failure;
          const matching = selected.find(
            (item) =>
              item.manifest.sha256 === pending.sha256 &&
              item.manifest.size === pending.size,
          );
          if (!matching) continue;
          setStage("Uploading " + pending.name);
          setUploaded(0);
          setUploadSize(pending.size);
          const handle = await request<UploadHandle>(
            path + selector + "&action=upload",
            { method: "POST" },
          );
          try {
            await uploadOriginal(
              handle,
              matching.file,
              task.signal,
              setUploaded,
            );
          } catch (uploadError) {
            task.signal.throwIfAborted();
            // Another tab or batch may have completed this immutable object.
            try {
              batch = await request<BatchSummary>(
                path + selector + "&action=verify",
                { method: "POST" },
              );
              setActive(batch);
              continue;
            } catch {
              throw uploadError;
            }
          }
          setStage("Verifying " + pending.name);
          batch = await request<BatchSummary>(
            path + selector + "&action=verify",
            { method: "POST" },
          );
        }
        setActive(batch);
      }
      // Each response commits its checkpoint. Reloading or closing the tab stops
      // future requests, and the history row can continue from the saved offset.
      setUploadSize(0);
      setStage("Parsing and importing hands");
      while (batch.files.some((file) => file.status === "processing")) {
        task.signal.throwIfAborted();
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
      if (
        (!batch.derivation ||
          (previous?.derivation === "ready" && batch.derivation === "ready")) &&
        batch.files.some((file) => file.processed > 0) &&
        batch.files.every(
          (file) => file.status === "complete" || file.status === "failed",
        )
      ) {
        batch = await request<BatchSummary>(path + "?action=recover", {
          method: "POST",
        });
        setActive(batch);
      }
      while (
        batch.derivation &&
        batch.derivation !== "ready" &&
        !batch.files.some(
          (file) => file.status === "pending" || file.status === "processing",
        )
      ) {
        task.signal.throwIfAborted();
        setStage(
          batch.derivation === "all-in"
            ? "Deriving all-in adjustments"
            : "Deriving " + batch.derivation + " statistics",
        );
        const result: { batch: BatchSummary; saved: number; failed: number } =
          await request(path + "?action=derive", { method: "POST" });
        const previousStage = batch.derivation;
        batch = result.batch;
        setActive(batch);
        if (previousStage === "core" && batch.derivation === "advanced")
          setDetail(await request<BatchDetail>(path));
        setDerivation((count) => count + result.saved);
      }
      setStage("");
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
      controller.current = null;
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
            <p className="text-sm font-medium">
              Drag and drop .txt or .zip files here
            </p>
            <input
              ref={input}
              type="file"
              multiple
              accept=".txt,text/plain,.zip,application/zip"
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
          {files.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {files.length} selected ·{" "}
              {sizeLabel(files.reduce((n, file) => n + file.size, 0))}
            </p>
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
            {busy && (
              <Button
                variant="outline"
                type="button"
                onClick={() =>
                  controller.current?.abort(
                    new Error("Paused. Resume from import history."),
                  )
                }
              >
                Pause
              </Button>
            )}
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
            UTF-8 .txt files. Up to {importLimits.files} files,{" "}
            {sizeLabel(importLimits.fileBytes)} and{" "}
            {importLimits.recordsPerFile.toLocaleString("en-US")} hands per
            file. Each batch can contain {sizeLabel(importLimits.batchBytes)}{" "}
            and {importLimits.recordsPerBatch.toLocaleString("en-US")} hands.
            ZIP expansion is limited to{" "}
            {sizeLabel(importLimits.expandedZipBytes)} of UTF-8 text entries.
            PokerIQ keeps the exact text entry bytes. Restore portable backups
            from Settings. Keep this page open during processing, or resume it
            from import history.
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
                {stage || labels[active.status]}
              </p>
              {uploadSize > 0 && (
                <progress
                  className="w-full accent-primary"
                  aria-label="Upload progress"
                  value={uploaded}
                  max={uploadSize}
                />
              )}
              <progress
                className="w-full accent-primary"
                aria-label="Import progress"
                value={counts.processed}
                max={Math.max(1, counts.detected)}
              />
              <p className="text-xs text-muted-foreground tabular-nums">
                {counts.processedFiles}/{active.files.length} files processed ·{" "}
                {counts.processed}/{counts.detected} hands checked ·{" "}
                {counts.imported} imported · {counts.duplicate} duplicates ·{" "}
                {counts.conflict} conflicts · {counts.partial} partial ·{" "}
                {counts.rejected + counts.unsupported} rejected
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {elapsed}s elapsed · {derivation} statistics calculations saved
              </p>
            </div>
          )}
        </Card>
      </div>
      {detail && (
        <ImportDetail
          key={detail.id}
          batch={detail}
          busy={busy}
          resume={() => void run(detail)}
          refresh={() => void inspect(detail)}
        />
      )}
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
                        {file.duplicateFile ? "Original file reused · " : ""}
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
                          file.status === "processing" ||
                          (batch.derivation &&
                            batch.derivation !== "ready")) && (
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

function ImportDetail({
  batch,
  busy,
  resume,
  refresh,
}: {
  batch: BatchDetail;
  busy: boolean;
  resume: () => void;
  refresh: () => void;
}) {
  const [sessions, setSessions] = useState<string[]>([]);
  const [grouping, setGrouping] = useState(false);
  const [groupFeedback, setGroupFeedback] = useState("");
  async function group() {
    setGrouping(true);
    setGroupFeedback("");
    try {
      const result = await request<{ sessions: string[] }>(
        endpoint + "/" + batch.id + "?action=group-sessions",
        { method: "POST" },
      );
      setSessions(result.sessions);
      setGroupFeedback(
        result.sessions.length
          ? `${result.sessions.length} imported sessions created.`
          : "No unassigned dated hands had enough information to create a session.",
      );
      refresh();
    } catch (failure) {
      setGroupFeedback(
        failure instanceof Error ? failure.message : "Session grouping failed.",
      );
    } finally {
      setGrouping(false);
    }
  }
  const count = totals(batch.files);
  const metrics = [
    ["Detected", count.detected],
    ["Imported", count.imported],
    ["Duplicates skipped", count.duplicate],
    ["Conflicts", count.conflict],
    ["Partially imported", count.partial],
    ["Fully imported", count.imported - count.partial],
    ["Rejected", count.rejected],
    ["Unsupported", count.unsupported],
    ["Failed files", count.failedFiles],
  ] as const;
  return (
    <Card
      className="space-y-4 p-5"
      aria-label={
        batch.derivation && batch.derivation !== "ready" && busy
          ? "Import preview"
          : "Import summary"
      }
    >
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
      {count.partial + count.rejected > 0 && (
        <p className="text-xs text-muted-foreground">
          These counts describe the original import. First results below use the
          latest saved hand revisions, including any recovered hands.
        </p>
      )}
      <FirstResults results={batch.results} batch={batch.id} />
      {!busy && count.partial + count.rejected > 0 && (
        <BatchRecovery batch={batch} refresh={refresh} />
      )}
      {count.imported > count.partial && (
        <div className="space-y-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || grouping}
            onClick={() => void group()}
          >
            {grouping
              ? "Grouping dated hands…"
              : "Group dated hands into sessions"}
          </Button>
          <p className="text-sm text-muted-foreground">
            Groups use the same hero, table, stakes and currency or tournament
            within this import. A gap over 60 minutes starts a new group.
            Recorded times without a timezone are grouped separately. Hands
            without a usable play time remain in Hand History.
          </p>
          {groupFeedback && (
            <p role="status" className="text-sm">
              {groupFeedback}
            </p>
          )}
          {sessions.map((id, index) => (
            <Link
              key={id}
              className="mr-3 text-sm text-primary underline"
              href={"/sessions/" + id}
            >
              Open session {index + 1}
            </Link>
          ))}
        </div>
      )}
      {batch.results.hands > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={resume}
          >
            {batch.derivation === "ready"
              ? "Recheck calculations"
              : "Continue statistics"}
          </Button>
          <p className="text-sm text-muted-foreground">
            Keep this page open while statistics run. Closing it pauses work at
            the last saved step.
          </p>
        </div>
      )}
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
              {record.handId && (
                <Link
                  className="mt-2 inline-block text-primary underline"
                  href={"/hand-history/" + record.handId}
                >
                  Open hand
                </Link>
              )}
              {(record.status === "partial" ||
                record.status === "rejected") && (
                <RecordRecovery
                  batch={batch.id}
                  file={file.index}
                  record={record}
                />
              )}
              <ul className="my-2 space-y-2">
                {record.issues.map((issue, index) => (
                  <li
                    key={issue.code + index}
                    className="break-words text-sm text-muted-foreground"
                  >
                    {issue.message}
                    <span className="ml-2 text-xs">
                      (
                      {issue.path.startsWith("bytes.")
                        ? "byte " + issue.path.slice(6)
                        : issue.path}
                      )
                    </span>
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

function FirstResults({
  results,
  batch,
}: {
  results: BatchDetail["results"];
  batch: string;
}) {
  if (results.hands === 0)
    return (
      <p className="text-sm text-muted-foreground">
        There are no saved hands from this import to analyze.
      </p>
    );
  const coverage = [
    ["Known hero", results.hero],
    ["Known position", results.position],
    ["Known UTC date", results.dated],
    ["Assigned to sessions", results.grouped],
    ["Reconciled result", results.reconciled],
    ["Core statistics ready", results.coreReady],
    ["Advanced statistics ready", results.advancedReady],
  ] as const;
  const rates = [
    ["vpip", "VPIP"],
    ["pfr", "PFR"],
    ["three_bet", "3-bet"],
    ["wtsd", "Went to showdown"],
    ["wsd", "Won at showdown"],
  ] as const;
  return (
    <section
      className="space-y-4 rounded-md border border-border p-4"
      aria-label="First results"
    >
      <div>
        <h3 className="font-semibold">First results</h3>
        <p className="text-sm text-muted-foreground">
          {results.hands} unique saved hands from this import, including any
          previously imported duplicates. Rates describe recorded opportunities
          and may shift substantially with more hands.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {coverage.map(([label, count]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">
              {count} / {results.hands}
            </dd>
          </div>
        ))}
      </dl>
      {results.failed > 0 && (
        <p className="text-sm text-destructive">
          {results.failed} statistics calculations could not finish.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        {rates.map(([key, label]) => {
          const row = results.rates[key];
          const eligible = Number(row?.denominator ?? 0);
          return (
            <div key={key}>
              <h4 className="text-muted-foreground">
                {eligible > 0 ? (
                  <Link
                    className="text-primary underline"
                    href={`/statistics?batch=${batch}&metric=${key}#statistics-drill`}
                  >
                    {label}
                  </Link>
                ) : (
                  label
                )}
              </h4>
              <p className="font-medium tabular-nums">
                {row && eligible > 0
                  ? `${((100 * Number(row.numerator)) / eligible).toFixed(1)}% · ${row.numerator}/${row.denominator}`
                  : "No eligible observations yet"}
              </p>
            </div>
          );
        })}
      </div>
      {results.units.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Net and BB/100 are unavailable until a hand result reconciles.
        </p>
      )}
      {results.units.map((unit) => {
        const label = unit.currency ?? "tournament chips";
        const scale = unit.minor_scale ?? 0;
        return (
          <div
            key={unit.tournament_id ?? `${unit.currency}:${unit.minor_scale}`}
            className="space-y-2 border-t border-border pt-3 text-sm"
          >
            <p className="font-medium">
              Known net {amountText(unit.net, unit.minor_scale ?? 0)} {label} ·{" "}
              {unit.hands} reconciled
              {unit.bb_stakes.length > 0 &&
                ` · ${bb100(unit.bb_stakes, String(unit.blind_count))} across ${unit.blind_count} hands with known blinds`}
            </p>
            {unit.curve.length > 0 && (
              <details>
                <summary className="cursor-pointer text-primary">
                  Show cumulative dated-hand results
                </summary>
                <ProfitChart
                  points={unit.curve.map((point) => ({
                    day: point.day,
                    delta: Number(point.increment) / 10 ** scale,
                    total: Number(point.cumulative) / 10 ** scale,
                    shownDelta: amountText(point.increment, scale),
                    shownTotal: amountText(point.cumulative, scale),
                    shownSpan: amountText(point.spanDelta, scale),
                    spanCount: point.spanCount,
                    count: 1,
                    href: "/hand-history/" + point.id,
                  }))}
                  basis="Reconciled hands with known UTC timestamps"
                  unit={label}
                  style="cumulative"
                />
              </details>
            )}
            {unit.position_net.length > 0 && (
              <p className="text-muted-foreground">
                Known net by position ·{" "}
                {unit.position_net
                  .map(
                    (row) =>
                      `${row.position} ${amountText(row.net, scale)} (${row.hands})`,
                  )
                  .join(" · ")}
              </p>
            )}
            {(
              [
                ["Largest wins", unit.winners],
                ["Largest losses", unit.losers],
              ] as const
            ).map(([heading, hands]) =>
              hands?.length ? (
                <div key={heading} className="flex flex-wrap gap-3">
                  <span className="text-muted-foreground">{heading}</span>
                  {hands.map((hand) => (
                    <Link
                      key={hand.id}
                      className="text-primary underline"
                      href={"/hand-history/" + hand.id}
                    >
                      {amountText(hand.net, unit.minor_scale ?? 0)} {label}
                    </Link>
                  ))}
                </div>
              ) : null,
            )}
          </div>
        );
      })}
      {results.positions.length > 0 && (
        <p className="text-sm text-muted-foreground">
          By position ·{" "}
          {results.positions
            .map(
              (row) =>
                `${row.position} ${row.hands} (${row.reconciled} reconciled)`,
            )
            .join(" · ")}
        </p>
      )}
      <div className="flex flex-wrap gap-4 text-sm">
        <Link
          className="text-primary underline"
          href={`/?scope=1&batch=${batch}`}
        >
          Open Overview
        </Link>
        <Link
          className="text-primary underline"
          href={`/statistics?batch=${batch}`}
        >
          Open Statistics
        </Link>
        <Link
          className="text-primary underline"
          href={`/hand-history?scope=1&source=import&batch=${batch}`}
        >
          Browse imported hands
        </Link>
        <Link
          className="text-primary underline"
          href={`/hand-history?scope=1&source=import&batch=${batch}&undated=true`}
        >
          Browse undated hands
        </Link>
      </div>
    </section>
  );
}

function RecordRecovery({
  batch,
  file,
  record,
}: {
  batch: string;
  file: number;
  record: FileDiagnostic;
}) {
  const [preview, setPreview] = useState<RecoveryPreview | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function check(apply: boolean) {
    setPending(true);
    setError("");
    try {
      const action = apply ? "apply-record" : "preview-record";
      setPreview(
        await request<RecoveryPreview>(
          `${endpoint}/${batch}?action=${action}&file=${file}&record=${record.index}`,
          { method: "POST" },
        ),
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not check the private original.",
      );
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="mt-2 space-y-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => void check(false)}
      >
        {pending ? "Checking original…" : "Preview with current parser"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {preview && (
        <div role="status" className="space-y-1 text-sm">
          <p>
            Parser {preview.originalParser} →{" "}
            {preview.currentParser ?? "unrecognized"} · {preview.before} →{" "}
            {preview.after}
          </p>
          <p>
            Hero {preview.hero ? "known" : "unknown"} · UTC{" "}
            {preview.timestamp ? "known" : "unknown"} · result{" "}
            {preview.financial ? "reconciled" : "unavailable"}
          </p>
          {Object.entries(preview.eligibility).length > 0 && (
            <p>
              Eligible metrics ·{" "}
              {Object.entries(preview.eligibility)
                .filter(([, yes]) => yes)
                .map(([key]) => key.replaceAll("_", " "))
                .join(", ") || "none"}
            </p>
          )}
          {preview.issues.map((issue, index) => (
            <p key={issue.code + index} className="text-muted-foreground">
              {issue.message}
            </p>
          ))}
          {preview.state === "available" && (
            <Button
              type="button"
              size="sm"
              disabled={pending}
              onClick={() => void check(true)}
            >
              Save recovered revision
            </Button>
          )}
          {preview.state === "conflict" && (
            <p>
              The existing hand was kept. Review its active revision in Hand
              History.
            </p>
          )}
          {preview.state === "unchanged" && (
            <p>
              The current parser found no safe revision to save for this record.
            </p>
          )}
          {(preview.state === "applied" ||
            preview.state === "already_applied") && (
            <p>
              The recovered revision is saved. Reopen Import Details and select
              Continue statistics.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function BatchRecovery({
  batch,
  refresh,
}: {
  batch: BatchDetail;
  refresh: () => void;
}) {
  type Candidate = { file: number; record: number; preview: RecoveryPreview };
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [unavailable, setUnavailable] = useState(0);
  const [offset, setOffset] = useState("");
  const operation = useRef<AbortController | null>(null);
  useEffect(() => () => operation.current?.abort(), []);
  async function review(apply: boolean) {
    setPending(true);
    setFeedback("");
    const path = endpoint + "/" + batch.id;
    let skipped = 0;
    const reviewed: Candidate[] = [];
    if (
      offset.trim() &&
      !/^[+-](?:0[0-9]|1[0-3]):[0-5][0-9]$|^[+-]14:00$/.test(offset.trim())
    ) {
      setFeedback(
        "Enter a source offset such as -05:00, or leave the field empty.",
      );
      setPending(false);
      return;
    }
    const task = new AbortController();
    operation.current = task;
    async function process(file: number, record: number) {
      task.signal.throwIfAborted();
      try {
        const preview = await request<RecoveryPreview>(
          `${path}?action=${apply ? "apply-record" : "preview-record"}&file=${file}&record=${record}${offset.trim() ? "&offset=" + encodeURIComponent(offset.trim()) : ""}`,
          { method: "POST", signal: task.signal },
        );
        reviewed.push({ file, record, preview });
      } catch (error) {
        if (error instanceof RequestError && [404, 409].includes(error.status))
          skipped++;
        else throw error;
      }
    }
    try {
      if (apply && candidates) {
        for (const item of candidates)
          if (item.preview.state === "available")
            await process(item.file, item.record);
        const applied = new Map(
          reviewed.map((item) => [`${item.file}:${item.record}`, item]),
        );
        setCandidates(
          (old) =>
            old?.map(
              (item) => applied.get(`${item.file}:${item.record}`) ?? item,
            ) ?? null,
        );
        setFeedback(
          `${reviewed.filter((item) => item.preview.state === "applied").length} recovered revisions saved. Select Continue statistics to update the results.`,
        );
        refresh();
      } else {
        for (const file of batch.files) {
          if (
            !file.artifactId ||
            (!file.counts.partial && !file.counts.rejected)
          )
            continue;
          let cursor = 0;
          while (cursor < file.processed) {
            const indices = await request<number[]>(
              `${path}?action=recovery-candidates&file=${file.index}&from=${cursor}`,
              { method: "POST", signal: task.signal },
            );
            if (!indices.length) break;
            for (const index of indices) await process(file.index, index);
            cursor = indices[indices.length - 1] + 1;
            setFeedback(
              `${reviewed.length + skipped} affected records checked…`,
            );
          }
        }
        setCandidates(reviewed);
        setUnavailable(skipped);
        setFeedback(
          "Preview ready. Your existing hands and revisions are unchanged.",
        );
      }
    } catch (failure) {
      setFeedback(
        task.signal.aborted
          ? "Paused. Saved revisions are retained."
          : failure instanceof Error
            ? failure.message
            : "Recovery could not finish.",
      );
      if (apply) refresh();
    } finally {
      operation.current = null;
      setPending(false);
    }
  }
  const available =
    candidates?.filter((item) => item.preview.state === "available") ?? [];
  const parserVersions = candidates
    ? [
        ...new Set(
          candidates.map(
            ({ preview }) =>
              `${preview.originalParser} → ${preview.currentParser ?? "unrecognized"}`,
          ),
        ),
      ]
    : [];
  return (
    <section
      className="space-y-2 rounded-md border border-border p-3 text-sm"
      aria-label="Recover this import"
    >
      <h3 className="font-semibold">Recover this import</h3>
      <p className="text-muted-foreground">
        Check partial and rejected records against the current parser using your
        private originals. Review the preview before saving.
      </p>
      <label className="flex flex-wrap items-center gap-2">
        Source UTC offset (optional)
        <input
          className="w-24 rounded-md border border-border bg-background p-1"
          value={offset}
          maxLength={6}
          placeholder="-05:00"
          disabled={pending}
          onChange={(event) => {
            setOffset(event.target.value);
            setCandidates(null);
            setFeedback("");
          }}
        />
      </label>
      <p className="text-muted-foreground">
        Enter an offset only if it applies to these records on their original
        dates. Explicit offsets in the file take precedence.
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => void review(false)}
        >
          Preview affected records
        </Button>
        {pending && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => operation.current?.abort()}
          >
            Pause
          </Button>
        )}
        {available.length > 0 && (
          <Button
            type="button"
            size="sm"
            disabled={pending}
            onClick={() => void review(true)}
          >
            Save {available.length} recovered{" "}
            {available.length === 1 ? "revision" : "revisions"}
          </Button>
        )}
      </div>
      {feedback && <p role="status">{feedback}</p>}
      {candidates && (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-muted-foreground">
          <li>Parser versions {parserVersions.join(", ") || "unavailable"}</li>
          <li>{available.length} safe updates</li>
          <li>
            {
              available.filter((item) => item.preview.before === "rejected")
                .length
            }{" "}
            formerly rejected records can be saved
          </li>
          <li>
            {
              available.filter((item) => item.preview.before === "partial")
                .length
            }{" "}
            partial hands can become complete
          </li>
          <li>
            {
              candidates.filter((item) => item.preview.diagnosticsChanged)
                .length
            }{" "}
            with changed diagnostics
          </li>
          <li>
            {
              candidates.filter((item) => item.preview.state === "conflict")
                .length
            }{" "}
            protected conflicts
          </li>
          <li>
            {available.filter((item) => item.preview.financial).length} proposed
            hands with reconciled results
          </li>
          <li>
            {
              available.filter((item) =>
                Object.values(item.preview.eligibility).some(Boolean),
              ).length
            }{" "}
            proposed hands qualify for tracked metrics
          </li>
          {unavailable > 0 && (
            <li>{unavailable} originals or record ranges unavailable</li>
          )}
        </ul>
      )}
    </section>
  );
}
