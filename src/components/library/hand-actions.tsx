"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { handRequest } from "./hand-controls";

export function HandActions({
  id,
  revision,
  edit,
  onDeleted,
  hideEdit = false,
}: {
  id: string;
  revision: string;
  edit?: () => void;
  onDeleted?: () => void;
  hideEdit?: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await handRequest({
        id,
        expected: revision,
        action: "delete",
        confirm: "DELETE",
      });
      if (onDeleted) onDeleted();
      else router.refresh();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "The hand could not be deleted.",
      );
    } finally {
      setBusy(false);
    }
  }
  const actionClass = buttonVariants("outline", "min-h-11");
  return (
    <details className="min-w-0">
      <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-border bg-card px-3 text-sm font-medium">
        Hand actions
      </summary>
      <div className="mt-1 flex min-w-0 flex-wrap gap-1">
        {!hideEdit &&
          (edit ? (
            <button type="button" className={actionClass} onClick={edit}>
              Edit hand
            </button>
          ) : (
            <Link
              className={actionClass}
              href={"/hand-history/build?hand=" + id}
            >
              Edit hand
            </Link>
          ))}
        <Link className={actionClass} href={"/hand-history/" + id}>
          View details
        </Link>
        {!confirm && (
          <button
            type="button"
            className={actionClass}
            onClick={() => {
              setConfirm(true);
              setError("");
            }}
          >
            Delete hand
          </button>
        )}
      </div>
      {confirm && (
        <div className="mt-2 space-y-2 rounded border border-destructive/40 p-2">
          <p className="text-sm">
            This permanently deletes the hand and its revisions. Session
            finances and shared originals stay in place.
          </p>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              disabled={busy}
              className={buttonVariants("outline", "min-h-11 text-destructive")}
              onClick={() => void remove()}
            >
              {busy ? "Deleting…" : "Permanently delete"}
            </button>
            <button
              type="button"
              disabled={busy}
              className={actionClass}
              onClick={() => {
                setConfirm(false);
                setError("");
              }}
            >
              Cancel deletion
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </details>
  );
}
