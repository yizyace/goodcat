export const HOLD_PAUSE_VIEW_KEY = "e" as const;
export const HOLD_PAUSE_VIEW_HINT = "E hold to view city";
export const HOLD_PAUSE_VIEW_HINT_Y = 552;
export const HOLD_PAUSE_VIEW_HINT_INK = "#ffffff";
export const HOLD_PAUSE_VIEW_HINT_FONT_SIZE = 16;

export type HoldPauseViewKeyEvent = {
  key: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  preventDefault(): void;
};

export function createHoldPauseView() {
  let held = false;
  return {
    get held(): boolean { return held; },
    handleKeyDown(event: HoldPauseViewKeyEvent, active: boolean): boolean {
      if (!active || event.key.toLowerCase() !== HOLD_PAUSE_VIEW_KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return false;
      held = true;
      event.preventDefault();
      return true;
    },
    handleKeyUp(event: { key: string }): boolean {
      if (event.key.toLowerCase() !== HOLD_PAUSE_VIEW_KEY || !held) return false;
      held = false;
      return true;
    },
    clear(): void { held = false; },
  };
}
