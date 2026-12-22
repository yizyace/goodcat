export type ScoreSize = "normal" | "large";
export const initialScoreSize: ScoreSize = "normal";
export type ScoreKey = Pick<KeyboardEvent, "key" | "repeat" | "ctrlKey" | "altKey" | "metaKey" | "shiftKey"> & {
  activePlay: boolean;
  editing: boolean;
};

export function nextScoreSize(current: ScoreSize, input: ScoreKey): ScoreSize {
  if (!input.activePlay || input.editing || input.repeat || input.key.toLowerCase() !== "g" ||
      input.ctrlKey || input.altKey || input.metaKey || input.shiftKey) return current;
  return current === "normal" ? "large" : "normal";
}

export function scoreView(points: number, size: ScoreSize) {
  return { text: points.toLocaleString(), large: size === "large" };
}

export function resolveScoreSize(override: ScoreSize | null, viewportWidth: number): ScoreSize {
  return override ?? (viewportWidth <= 700 ? "large" : initialScoreSize);
}

export function bindScoreReset(button: Pick<HTMLElement, "addEventListener" | "blur">, reset: () => void): void {
  button.addEventListener("click", (event) => {
    // Keyboard activation has zero clicks. Keep focus for keyboard users.
    if (event.detail > 0) button.blur();
    reset();
  });
}
