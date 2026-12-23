export const TIP_STORAGE_KEY = "goodcat.nextTip";
export const TIPS: readonly string[] = [
  "Heroes walk through houses, kittens do not.",
  "A kitten in your beam stands still.",
  "The sooner the rescue, the higher the score.",
  "The boss gives up after three hits.",
];
export const TIP_INK = "#ffdc75";
export const TITLE_TIP_Y = 281;

export function getTitleTip(storage: Pick<Storage, "getItem" | "setItem"> | null): string {
  let index = 0;
  if (storage) {
    try {
      const saved = storage.getItem(TIP_STORAGE_KEY);
      if (saved !== null && /^(0|[1-9]\d*)$/.test(saved)) {
        const parsed = Number(saved);
        if (Number.isSafeInteger(parsed) && parsed >= 0 && parsed < TIPS.length) index = parsed;
      }
    } catch { /* Blocked storage behaves like a missing preference. */ }
  }
  const tip = TIPS[index];
  if (storage) {
    try { storage.setItem(TIP_STORAGE_KEY, String((index + 1) % TIPS.length)); }
    catch { /* Keep the selected tip even when persistence is blocked. */ }
  }
  return tip;
}

export function drawTitleTip(ctx: CanvasRenderingContext2D, tip: string, canvasWidth: number): void {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = TIP_INK;
  ctx.font = "bold 18px system-ui";
  ctx.fillText(tip, canvasWidth / 2, TITLE_TIP_Y);
  ctx.restore();
}
