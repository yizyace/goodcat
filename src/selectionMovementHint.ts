export type SelectionPhase = "solo" | "coop-first" | "coop-second";

export interface SelectionMovementHint {
  readonly player: "P1" | "P2";
  readonly keys: readonly string[];
  readonly text: string;
}

const P1_HINT: SelectionMovementHint = Object.freeze({
  player: "P1",
  keys: Object.freeze(["←", "↑", "↓", "→"]),
  text: "Gameplay movement: P1 uses arrow keys",
});
const P2_HINT: SelectionMovementHint = Object.freeze({
  player: "P2",
  keys: Object.freeze(["W", "A", "S", "D"]),
  text: "Gameplay movement: P2 uses WASD",
});

export function getSelectionMovementHint(phase: SelectionPhase): SelectionMovementHint {
  return phase === "coop-second" ? P2_HINT : P1_HINT;
}
