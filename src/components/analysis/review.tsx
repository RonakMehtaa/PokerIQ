"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";

export function ReviewFlag({
  hand,
  revision,
  reviewed,
  onChange,
}: {
  hand: string;
  revision: string;
  reviewed: boolean;
  onChange?: (value: boolean) => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <span className="inline-flex flex-col items-start">
      <button
        type="button"
        disabled={pending}
        className={buttonVariants("outline", "min-h-9")}
        onClick={async () => {
          setError("");
          setPending(true);
          try {
            const response = await fetch("/api/hand-study", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "review",
                hand,
                revision,
                reviewed: !reviewed,
              }),
            });
            if (!response.ok) throw new Error((await response.json()).message);
            onChange?.(!reviewed);
            router.refresh();
          } catch {
            setError("Review status could not be changed.");
          } finally {
            setPending(false);
          }
        }}
      >
        {pending ? "Saving…" : reviewed ? "Mark unreviewed" : "Mark reviewed"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
