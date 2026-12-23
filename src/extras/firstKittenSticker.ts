export const FIRST_KITTEN_STICKER_KEY = "goodcat.sticker.01";
export const FIRST_KITTEN_STICKER_NAME = "Rescue Star";
export const FIRST_KITTEN_STICKER_MESSAGE = "New sticker: Rescue Star";
export const FIRST_KITTEN_STICKER_INK = "#172033";
export const FIRST_KITTEN_STICKER_TEXT = "18px";
export const FIRST_KITTEN_STICKER_DURATION_MS = 4000;

export function awardFirstKittenSticker(
  storage: Pick<Storage, "getItem" | "setItem">,
): boolean {
  try {
    if (storage.getItem(FIRST_KITTEN_STICKER_KEY) === "yes") return false;
    storage.setItem(FIRST_KITTEN_STICKER_KEY, "yes");
    return true;
  } catch {
    return false;
  }
}
