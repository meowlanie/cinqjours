"use client";

import { useEffect } from "react";
import { startSync } from "@/lib/sync/engine";

const EDITING = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function isEditing(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  if (EDITING.has(el.tagName)) return true;
  return (el as HTMLElement).isContentEditable === true;
}

/**
 * Starts background sync once per page load. This renders nothing; the settings
 * card owns all the UI.
 *
 * When another device's progress is applied locally, the app's React state is
 * already stale, so reload. Skipping the reload while a field or the recorder is
 * focused means an edit in flight is never thrown away; those values are
 * already in storage and appear on the next open.
 */
export function SyncBoot() {
  useEffect(() => {
    return startSync({
      onApplied: () => {
        if (isEditing()) return;
        window.location.reload();
      },
    });
  }, []);
  return null;
}
