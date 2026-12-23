import { getBossStatus, type BossStatusInput } from "./bossStatus";
import { countKittens, type KittenRosterEntry } from "./kittenCounts";

export function renderRescueTotals(
  band: HTMLElement,
  counts: HTMLElement,
  status: HTMLElement,
  screen: "mode-select" | "character-select" | "playing" | "intermission" | "score-entry",
  roster: readonly KittenRosterEntry[],
  boss: BossStatusInput | null,
  nowMs: number,
): boolean {
  const visible = screen === "playing" || screen === "intermission";
  let rescueText = "";
  if (visible) {
    const { rescued, remaining } = countKittens(roster);
    rescueText = `Rescued: ${rescued} · Remaining: ${remaining}`;
  }

  const info = screen === "playing" ? getBossStatus(boss, nowMs) : null;
  let bossText = "";
  if (info) {
    const cue = info.state === "shielded"
      ? `Shielded ${info.seconds} ${info.seconds === 1 ? "second" : "seconds"}`
      : info.state === "caught" ? "Caught" : "Ready";
    bossText = `Boss hits ${info.hits}/${info.total} · ${cue}`;
  }

  // Avoid announcing identical text or measuring the band on every frame.
  let changed = false;
  if (counts.textContent !== rescueText) {
    counts.textContent = rescueText;
    changed = true;
  }
  if (status.textContent !== bossText) {
    status.textContent = bossText;
    changed = true;
  }
  if (status.hidden !== !info) {
    status.hidden = !info;
    changed = true;
  }
  if (band.hidden !== !visible) {
    band.hidden = !visible;
    changed = true;
  }
  return changed;
}
