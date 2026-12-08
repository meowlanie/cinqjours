"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { loadResourceStore, saveResourceStore } from "@/lib/resourceStore";
import { CinqJoursApp } from "@/components/CinqJoursApp";
import { SettingsProvider } from "@/lib/settings";
import { OnboardingModal } from "@/components/OnboardingModal";
import { SyncBoot } from "@/components/SyncBoot";

const LS_RESOURCES = "cj-resources";
const LS_VOCAB = "cj-vocab";

function readLs<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function Page() {
  const [resources, setResources] = useState<Record<string, unknown>[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Primary local store is IndexedDB (large quota). Migrate any legacy
        // localStorage data once so existing resources aren't lost.
        let local = await loadResourceStore();
        if (local.length === 0) {
          const legacy = readLs<Record<string, unknown>[]>(LS_RESOURCES, []);
          if (legacy.length > 0) {
            local = legacy;
            await saveResourceStore(legacy);
            try {
              window.localStorage.removeItem(LS_RESOURCES);
            } catch {
              /* ignore */
            }
          }
        }
        if (cancelled) return;
        if (local.length > 0) setResources(local);
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistResources: Dispatch<SetStateAction<Record<string, unknown>[]>> = (next) => {
    setResources((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      void saveResourceStore(resolved);
      try {
        window.localStorage.setItem(LS_RESOURCES, JSON.stringify(resolved));
      } catch {
        /* best-effort cache only; IndexedDB is the source of truth */
      }
      return resolved;
    });
  };

  return (
    <SettingsProvider>
      <SyncBoot />
      {loaded && (
        <CinqJoursApp
          resources={resources}
          setResources={persistResources}
          lsKey={LS_VOCAB}
        />
      )}
      <OnboardingModal />
    </SettingsProvider>
  );
}
