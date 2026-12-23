"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DraftPlan } from "../../../draft/plan.ts";
import { savePlan } from "../../actions.ts";

/** "conflict": another tab saved or deleted this plan, so this tab no longer saves. */
export type SaveStatus = "saved" | "saving" | "failed" | "conflict";

/**
 * Saves the plan after every change, one save at a time and always the latest version.
 * `flush` waits for that and reports whether everything is saved; it also retries a failed save.
 */
export function useAutosave(id: string, plan: DraftPlan, initialRevision: number) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const latest = useRef(plan);
  const saved = useRef(plan);
  const revision = useRef<number | null>(initialRevision);
  const running = useRef<Promise<boolean> | null>(null);

  const flush = useCallback((): Promise<boolean> => {
    const run = async (): Promise<boolean> => {
      try {
        while (latest.current !== saved.current) {
          if (revision.current === null) return false;
          setStatus("saving");
          const sending = latest.current;
          revision.current = await savePlan(id, sending, revision.current);
          if (revision.current === null) {
            setStatus("conflict");
            return false;
          }
          saved.current = sending;
        }
        if (revision.current === null) return false;
        setStatus("saved");
        return true;
      } catch {
        setStatus("failed");
        return false;
      } finally {
        running.current = null;
      }
    };
    return (running.current ??= run());
  }, [id]);

  useEffect(() => {
    latest.current = plan;
    if (plan !== saved.current) void flush();
  }, [plan, flush]);

  useEffect(() => {
    if (status === "saved" || status === "conflict") return; // after a conflict there is nothing left to wait for
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [status]);

  return { status, flush };
}
