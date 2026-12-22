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

export function nextScoreSize(current: ScoreSize, input: ScoreSizeInput): ScoreSize {
  if (input.key.toLowerCase() !== "l" || input.repeat || input.held ||
      input.ctrlKey || input.metaKey || input.altKey || input.shiftKey ||
      !input.activePlay || input.editing) return current;
  return current === "normal" ? "large" : "normal";
}
