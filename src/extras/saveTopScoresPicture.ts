export const SAVE_TOP_SCORES_KEY = "o";
export const FILE_WORD = "keepsake";
export const SAVED_TEXT = "Picture saved to this device";
export const TOP_SCORES_HINT_Y = 622;
export const TOP_SCORES_HINT = "O save top scores";

export type ScorePictureEntry = { name: string; score: number; date: string };
export type SaveTopScoresPictureOptions = {
  entries: readonly ScorePictureEntry[];
  now?: Date;
  capture: (entries: readonly ScorePictureEntry[]) => HTMLCanvasElement;
  download: (canvas: HTMLCanvasElement, filename: string) => void;
  onSaved?: (filename: string) => void;
};

export function shouldSaveTopScoresPicture(
  event: Pick<KeyboardEvent, "key" | "repeat" | "ctrlKey" | "metaKey" | "altKey">,
  screen: "title" | "other",
  hasScores: boolean,
): boolean {
  return event.key.toLowerCase() === SAVE_TOP_SCORES_KEY && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && screen === "title" && hasScores;
}

export function isTopScoresPictureKey(event: Pick<KeyboardEvent, "key" | "repeat" | "ctrlKey" | "metaKey" | "altKey">): boolean {
  return event.key.toLowerCase() === SAVE_TOP_SCORES_KEY && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
}

export function saveTopScoresPicture(options: SaveTopScoresPictureOptions): string | null {
  if (options.entries.length === 0) return null;
  const entries = options.entries.slice(0, 5);
  const now = options.now ?? new Date();
  const filename = `${FILE_WORD}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}.png`;
  const captured = options.capture(entries);
  options.download(captured, filename);
  options.onSaved?.(filename);
  return filename;
}
