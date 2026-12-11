"use client";
import { useEffect } from "react";
import {
  bindOwner,
  envelope,
  visibleOwner,
} from "@/application/poker/offline/vault";
export function OfflineAccountBoundary({ owner }: { owner: string }) {
  useEffect(() => {
    let active = true;
    if (visibleOwner() !== owner) bindOwner(null);
    envelope(owner)
      .then((row) => {
        if (active) bindOwner(row ? owner : null);
      })
      .catch(() => {
        if (active) bindOwner(null);
      });
    return () => {
      active = false;
    };
  }, [owner]);
  return null;
}
