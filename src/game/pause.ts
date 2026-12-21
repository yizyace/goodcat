export type PauseKeyEvent = { key: string; repeat?: boolean; preventDefault(): void };

export function createPauseController({ onChange, onBlur }: { onChange: (paused: boolean) => void; onBlur?: () => void }) {
  let paused = false;
  let pHeld = false;
  return {
    get paused() { return paused; },
    handleKeyDown(event: PauseKeyEvent) {
      if (event.key.toLowerCase() !== "p") return;
      event.preventDefault();
      if (pHeld || event.repeat) return;
      pHeld = true;
      paused = !paused;
      onChange(paused);
    },
    handleKeyUp(event: { key: string }) {
      if (event.key.toLowerCase() === "p") pHeld = false;
    },
    handleBlur() {
      onBlur?.();
      pHeld = false;
      if (!paused) { paused = true; onChange(true); }
    },
    reset() { paused = false; pHeld = false; onChange(false); },
  };
}
