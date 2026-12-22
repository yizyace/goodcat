const SCOREBOARD_KEY = "goodcat.scoreboard.v1";

export function readTitleBestScores(
  storage?: Pick<Storage, "getItem">,
): { p1: number | null; p2: number | null } {
  const empty = (): { p1: number | null; p2: number | null } => ({ p1: null, p2: null });
  try {
    const reader = storage ?? globalThis.localStorage;
    const raw = reader.getItem(SCOREBOARD_KEY);
    if (raw === null) return empty();
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return empty();
    const root = parsed as { p1?: unknown; p2?: unknown };
    const best = (list: unknown): number | null => {
      if (!Array.isArray(list)) return null;
      let maximum: number | null = null;
      for (const entry of list) {
        if (entry === null || typeof entry !== "object" || Array.isArray(entry)) continue;
        const score = (entry as { score?: unknown }).score;
        if (typeof score === "number" && Number.isSafeInteger(score) && score >= 0 && (maximum === null || score > maximum)) maximum = score;
      }
      return maximum;
    };
    return { p1: best(root.p1), p2: best(root.p2) };
  } catch {
    return empty();
  }
}
