export type StickerAlbumEntry = { key: string; number: string; name: string };

export interface StorageLike {
  getItem(key: string): string | null;
}

export interface StickerAlbumCanvas {
  save(): void;
  restore(): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  fillText(text: string, x: number, y: number): void;
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textAlign: string;
  textBaseline: string;
}

export const STICKER_ALBUM_ENTRIES: readonly StickerAlbumEntry[] = [
  { key: "goodcat.sticker.01", number: "01", name: "Rescue Star" },
  { key: "goodcat.sticker.02", number: "02", name: "Teamwork Star" },
  { key: "goodcat.sticker.03", number: "03", name: "Hero Buddy" },
];

export function readEarnedStickers(storage: StorageLike | null): StickerAlbumEntry[] {
  if (!storage) return [];
  try {
    return STICKER_ALBUM_ENTRIES.filter((entry) => storage.getItem(entry.key) === "yes");
  } catch {
    return [];
  }
}

export function drawStickerAlbum(ctx: StickerAlbumCanvas, stickers: readonly StickerAlbumEntry[]): void {
  if (stickers.length === 0) return;

  ctx.save();
  ctx.fillStyle = "rgba(12, 18, 46, 0.82)";
  ctx.fillRect(776, 40, 164, 180);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 16px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Stickers", 858, 62);
  stickers.forEach((sticker, index) => ctx.fillText(`${sticker.number} ${sticker.name}`, 858, 92 + 34 * index));
  ctx.restore();
}
