export type ScoreSize = "normal" | "large";
export type ScoreSizeInput = {
  key: string;
  repeat: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  activePlay: boolean;
  editing: boolean;
  held: boolean;
};

export function resolveScoreSize(override: ScoreSize | null, viewportWidth: number): ScoreSize {
  return override ?? (viewportWidth <= 700 ? "large" : "normal");
}

export function canChangeScoreSize(input: ScoreSizeInput): boolean {
  return input.activePlay && !input.editing && !input.repeat && !input.held &&
    !input.ctrlKey && !input.metaKey && !input.altKey && !input.shiftKey;
}

export function nextScoreSize(current: ScoreSize, input: ScoreSizeInput): ScoreSize {
  if (input.key.toLowerCase() !== "l" || !canChangeScoreSize(input)) return current;
  return current === "normal" ? "large" : "normal";
}
