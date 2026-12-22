export type BossStatusInput = Readonly<{
  kind: "puppy" | "burglar";
  hitsTaken: number;
  invulnUntil: number;
  caught: boolean;
}>;

export function formatBossStatus(boss: BossStatusInput | null, hitsToCatch: number, nowMs: number): string | null {
  if (boss === null) return null;
  const suffix = boss.caught
    ? "Caught"
    : boss.invulnUntil > nowMs
      ? `Shielded ${Math.ceil((boss.invulnUntil - nowMs) / 1000)}s`
      : "Ready";
  return `Boss hits: ${boss.hitsTaken}/${hitsToCatch} · ${suffix}`;
}
