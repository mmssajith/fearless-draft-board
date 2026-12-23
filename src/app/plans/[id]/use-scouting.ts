import { useEffect, useState } from "react";
import type { TeamScouting } from "../../../scouting/stats.ts";

export interface Scouting {
  /** Null while loading and after a failure. */
  data: TeamScouting | null;
  failed: boolean;
  retry: () => void;
}

/** The games of one team, fetched when the team changes. */
export function useScouting(teamId: string): Scouting {
  const [data, setData] = useState<TeamScouting | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch(`/scouting/${encodeURIComponent(teamId)}`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [teamId, attempt]);
  // Never show one team's numbers under another team's name while the next one loads.
  return { data: data?.teamId === teamId ? data : null, failed, retry: () => setAttempt((n) => n + 1) };
}
