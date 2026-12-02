import type { HistoryEntry } from "../shared/types";

export interface TruncateOptions {
  keepRecent?: number; // entries kept in full
  oldObservationMax?: number;
  recentObservationMax?: number;
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "\n...[truncated]" : s);

/** Keep the last `keepRecent` entries intact; shrink older observations and drop older patches. */
export function truncateTrajectory(history: HistoryEntry[], opts: TruncateOptions = {}): HistoryEntry[] {
  const { keepRecent = 2, oldObservationMax = 200, recentObservationMax = 1500 } = opts;
  const cut = history.length - keepRecent;
  return history.map((h, i) =>
    i < cut
      ? { thought: clip(h.thought, 200), code: "// [earlier patch omitted]", observation: clip(h.observation, oldObservationMax) }
      : { ...h, observation: clip(h.observation, recentObservationMax) },
  );
}
