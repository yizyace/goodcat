export const SAVE_PICTURE_KEY: "n" = "n";
export const FILE_WORD: "keepsake" = "keepsake";
export const SAVED_TEXT: "Picture saved to this device" = "Picture saved to this device";

export interface PictureCanvas {
  width: number;
  height: number;
  toBlob(callback: (blob: Blob | null) => void, type?: string): void;
}

export interface SavePictureOptions {
  canvas: PictureCanvas;
  now: Date;
  createObjectURL(blob: Blob): string;
  revokeObjectURL(url: string): void;
  download(url: string, filename: string): void;
}

export function savePausedPicture(options: SavePictureOptions): boolean {
  try {
    options.canvas.toBlob(blob => {
      if (!blob) return;
      const url = options.createObjectURL(blob);
      const date = options.now;
      const filename = `${FILE_WORD}-${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}.png`;
      try { options.download(url, filename); }
      finally { options.revokeObjectURL(url); }
    }, "image/png");
    return true;
  } catch {
    return false;
  }
}

export function shouldSavePausedPicture(
  event: Pick<KeyboardEvent, "key" | "repeat" | "ctrlKey" | "metaKey" | "altKey">,
  paused: boolean,
  eligible: boolean,
): boolean {
  return paused && eligible && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === SAVE_PICTURE_KEY;
}
