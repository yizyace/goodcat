export type BossStatusInput = Readonly<{
  kind: "puppy" | "burglar";
  hitsTaken: number;
  invulnUntil: number;
  caught: boolean;
}>;

export type BossStatus = Readonly<
  | { hits: number; total: 3; state: "ready" | "caught"; seconds: null }
  | { hits: number; total: 3; state: "shielded"; seconds: number }
>;

// nowMs and invulnUntil share the gameplay clock, which freezes during pause.
export function getBossStatus(boss: BossStatusInput | null, nowMs: number): BossStatus | null {
  if (!boss) return null;

  const hits = boss.hitsTaken;
  if (boss.caught) return { hits, total: 3, state: "caught", seconds: null };

  const remainingMs = boss.invulnUntil - nowMs;
  if (remainingMs > 0) {
    return { hits, total: 3, state: "shielded", seconds: Math.ceil(remainingMs / 1000) };
  }
  return { hits, total: 3, state: "ready", seconds: null };
}
