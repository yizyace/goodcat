export const TWO_HERO_STICKER_KEY = "goodcat.sticker.02";
export const TWO_HERO_STICKER_NAME = "Teamwork Star";
export const TWO_HERO_STICKER_MESSAGE = "New sticker: " + TWO_HERO_STICKER_NAME;
export const TWO_HERO_STICKER_INK = "#ffffff";
export const TWO_HERO_STICKER_TEXT = "18 px";
export const TWO_HERO_STICKER_DURATION_MS = 4000;

export function awardTwoHeroSticker(
  playerCount: 1 | 2,
  storage?: Pick<Storage, "getItem" | "setItem">,
): boolean {
  if (playerCount !== 2) return false;
  try {
    const target = storage ?? window.localStorage;
    if (target.getItem(TWO_HERO_STICKER_KEY) === "yes") return false;
    try { target.setItem(TWO_HERO_STICKER_KEY, "yes"); } catch { /* best-effort persistence */ }
  } catch { /* storage may be unavailable */ }
  return true;
}
