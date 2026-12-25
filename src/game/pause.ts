export type PauseKeyEvent = { key: string; repeat?: boolean; preventDefault(): void };

export function createPauseController({ onChange, onBlur, onCountdown, onRestart, onReturnToTitle }: {
  onChange: (paused: boolean) => void;
  onBlur?: () => void;
  onCountdown?: (digit: number | null) => void;
  onRestart?: () => void;
  onReturnToTitle?: () => void;
}) {
  let paused = false;
  let pHeld = false;
  let cHeld = false;
  let elapsed = 0;
  let digit: number | null = null;
  let confirmingRestart = false;
  let confirmingReturnToTitle = false;
  let inactivityElapsed = 0;
  const held = new Set<string>();
  const setDigit = (next: number | null) => { digit = next; onCountdown?.(next); };
  const cancel = () => { if (digit !== null) setDigit(null); elapsed = 0; };
  const resume = () => { cancel(); paused = false; onChange(false); };
  return {
    get paused() { return paused; },
    get countdown() { return digit; },
    get confirmingRestart() { return confirmingRestart; },
    get confirmingReturnToTitle() { return confirmingReturnToTitle; },
    setPaused(next: boolean) { paused = next; onChange(next); },
    handlePointerActivation() {
      if (!paused || digit !== null || confirmingRestart || confirmingReturnToTitle) return;
      elapsed = 0;
      setDigit(3);
    },
    handleKeyDown(event: PauseKeyEvent) {
      const key = event.key.toLowerCase();
      if (confirmingReturnToTitle) {
        if (key === "enter" || key === "escape") event.preventDefault();
        if (event.repeat || held.has(key)) return;
        if (key === "enter") { held.add(key); confirmingReturnToTitle = false; onReturnToTitle?.(); }
        else if (key === "escape") { held.add(key); confirmingReturnToTitle = false; }
        return;
      }
      if (confirmingRestart) {
        if (key === "enter" || key === "escape") event.preventDefault();
        if (event.repeat) return;
        if (key === "enter" && !held.has(key)) { held.add(key); onRestart?.(); confirmingRestart = false; }
        else if (key === "escape" && !held.has(key)) { held.add(key); confirmingRestart = false; }
        return;
      }
      if (key === "r" && paused && digit === null) {
        event.preventDefault();
        if (!event.repeat && !held.has(key)) { held.add(key); confirmingRestart = true; }
        return;
      }
      if (key === "escape" && paused && digit === null) {
        event.preventDefault();
        if (!event.repeat && !held.has(key)) {
          held.add(key);
          confirmingReturnToTitle = true;
        }
        return;
      }
      if (key === "t" && paused && digit === null) {
        event.preventDefault();
        if (!event.repeat && !held.has(key)) { held.add(key); confirmingReturnToTitle = true; }
        return;
      }
      if (key !== "p" && key !== "c") return;
      event.preventDefault();
      if (key === "p") {
        if (pHeld || event.repeat) return;
        pHeld = true;
        if (digit !== null) cancel(); else if (paused) resume(); else { paused = true; onChange(true); }
        return;
      }
      if (cHeld || event.repeat) return;
      cHeld = true;
      if (paused && digit === null) { elapsed = 0; setDigit(3); }
    },
    handleKeyUp(event: { key: string }) {
      if (event.key.toLowerCase() === "p") pHeld = false;
      if (event.key.toLowerCase() === "c") cHeld = false;
      held.delete(event.key.toLowerCase());
    },
    handleBlur() {
      onBlur?.(); pHeld = false; cHeld = false;
      if (confirmingRestart) { confirmingRestart = false; held.clear(); return; }
      if (confirmingReturnToTitle) { confirmingReturnToTitle = false; held.clear(); return; }
      if (digit !== null) cancel();
      else if (!paused) { paused = true; onChange(true); }
    },
    advanceCountdown(deltaMs: number): number | null {
      if (digit === null) return null;
      elapsed += Math.max(0, deltaMs);
      if (elapsed >= 3000) { resume(); return null; }
      const next = 3 - Math.floor(elapsed / 1000);
      if (next !== digit) setDigit(next);
      return digit;
    },
    advanceInactivity(deltaMs: number, active: boolean): boolean {
      if (!active || paused || digit !== null) { inactivityElapsed = 0; return false; }
      inactivityElapsed += Math.max(0, deltaMs);
      if (inactivityElapsed < 120_000) return false;
      inactivityElapsed = 0;
      paused = true;
      onChange(true);
      return true;
    },
    recordActivity() { inactivityElapsed = 0; },
    reset() { cancel(); inactivityElapsed = 0; paused = false; confirmingRestart = false; confirmingReturnToTitle = false; held.clear(); pHeld = false; cHeld = false; onChange(false); },
  };
}
