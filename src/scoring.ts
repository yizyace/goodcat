// Generous numbers so end-of-game totals feel meaningful.
const KITTEN_BASE_POINTS = 5_000;
const KITTEN_DECAY_PER_SEC = 200;
const KITTEN_MIN_POINTS = 500;
const BOSS_POINTS_MULTIPLIER = 3;
const BOSS_BASE_POINTS = KITTEN_BASE_POINTS * BOSS_POINTS_MULTIPLIER;
const BOSS_DECAY_PER_SEC = KITTEN_DECAY_PER_SEC * BOSS_POINTS_MULTIPLIER;
const BOSS_MIN_POINTS = KITTEN_MIN_POINTS * BOSS_POINTS_MULTIPLIER;

export function pointsForKitten(k: { spawnTime: number }, now: number): number {
  const elapsedSec = Math.max(0, now - k.spawnTime) / 1000;
  const raw = KITTEN_BASE_POINTS - elapsedSec * KITTEN_DECAY_PER_SEC;
  return Math.max(KITTEN_MIN_POINTS, Math.round(raw));
}

export function pointsForBoss(
  b: { spawnTime: number; totalInvulnTime: number },
  now: number,
): number {
  // Invulnerability pauses scoring decay.
  const activeMs = (now - b.spawnTime) - b.totalInvulnTime;
  const elapsedSec = Math.max(0, activeMs / 1000);
  const raw = BOSS_BASE_POINTS - elapsedSec * BOSS_DECAY_PER_SEC;
  return Math.max(BOSS_MIN_POINTS, Math.round(raw));
}
