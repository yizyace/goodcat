export const TITLE_LETTER_HOP_STAGGER_MS = 90;
export const TITLE_LETTER_HOP_DURATION_MS = 360;
export const TITLE_LETTER_HOP_HEIGHT = 8;
export const TITLE_LETTER_HOP_CYCLE_MS = 1500;

export type TitleMotionPreference = "reduce" | "full";

export function getTitleLetterHopOffset(
  elapsedMs: number,
  letterIndex: number,
  preference: TitleMotionPreference
): number {
  if (preference === "reduce" || !Number.isFinite(elapsedMs) || elapsedMs < 0 || !Number.isInteger(letterIndex) || letterIndex < 0) return 0;
  const cycleTime = ((elapsedMs - letterIndex * TITLE_LETTER_HOP_STAGGER_MS) % TITLE_LETTER_HOP_CYCLE_MS + TITLE_LETTER_HOP_CYCLE_MS) % TITLE_LETTER_HOP_CYCLE_MS;
  if (cycleTime >= TITLE_LETTER_HOP_DURATION_MS) return 0;
  return -TITLE_LETTER_HOP_HEIGHT * Math.sin(Math.PI * cycleTime / TITLE_LETTER_HOP_DURATION_MS);
}

export function getTitleLetterBaselines(
  text: string,
  baselineY: number,
  elapsedMs: number,
  preference: TitleMotionPreference
): number[] {
  return Array.from(text, (_, index) => baselineY + getTitleLetterHopOffset(elapsedMs, index, preference));
}
