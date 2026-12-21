export type CueDirection = "up" | "up-right" | "right" | "down-right" | "down" | "down-left" | "left" | "up-left";
export type CuePoint = Readonly<{ x: number; y: number }>;
export type CuePlayer = Readonly<{ id: string; position: CuePoint }>;
export type CueKitten = Readonly<{ id: string; position: CuePoint; saved: boolean }>;
export type LastKittenCueInput = Readonly<{
  active: boolean;
  paused: boolean;
  deltaMs: number;
  players: readonly CuePlayer[];
  kittens: readonly CueKitten[];
}>;
export type LastKittenCueState = Readonly<{ activeMs: number; targetId: string | null }>;
export type LastKittenCueResult = Readonly<{
  state: LastKittenCueState;
  direction: CueDirection | null;
  visible: boolean;
  anchor: CuePoint | null;
}>;
export const LAST_KITTEN_CUE_DELAY_MS = 5000;
export function createLastKittenCueState(): LastKittenCueState {
  return { activeMs: 0, targetId: null };
}

export function advanceLastKittenCue(state: LastKittenCueState, input: LastKittenCueInput): LastKittenCueResult {
  if (input.paused) {
    const target = input.kittens.find(kitten => !kitten.saved && kitten.id === state.targetId);
    if (!input.active || !target || input.kittens.filter(kitten => !kitten.saved).length !== 1 || input.players.length === 0 || state.activeMs < LAST_KITTEN_CUE_DELAY_MS) {
      return { state, direction: null, visible: false, anchor: null };
    }
    const anchor = centroid(input.players);
    const direction = directionTo(target.position, anchor);
    return { state, direction, visible: direction !== null, anchor: direction ? anchor : null };
  }
  const eligible = input.kittens.filter(k => !k.saved);
  if (!input.active || eligible.length !== 1 || input.players.length === 0) {
    return { state: createLastKittenCueState(), direction: null, visible: false, anchor: null };
  }
  const target = eligible[0];
  const changed = state.targetId !== target.id;
  const activeMs = (changed ? 0 : state.activeMs) + Math.max(0, input.deltaMs);
  const next = { activeMs, targetId: target.id };
  if (activeMs < LAST_KITTEN_CUE_DELAY_MS) {
    return { state: next, direction: null, visible: false, anchor: null };
  }
  const anchor = centroid(input.players);
  const direction = directionTo(target.position, anchor);
  if (!direction) return { state: next, direction: null, visible: false, anchor: null };
  return { state: next, direction, visible: true, anchor };
}

function centroid(players: readonly CuePlayer[]): CuePoint {
  return {
    x: players.reduce((sum, player) => sum + player.position.x, 0) / players.length,
    y: players.reduce((sum, player) => sum + player.position.y, 0) / players.length,
  };
}

function directionTo(target: CuePoint, anchor: CuePoint): CueDirection | null {
  const dx = target.x - anchor.x;
  const dy = target.y - anchor.y;
  if (dx === 0 && dy === 0) return null;
  const dirs: CueDirection[] = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"];
  const index = ((Math.floor((Math.atan2(dy, dx) + Math.PI / 8) / (Math.PI / 4)) % 8) + 8) % 8;
  return dirs[index];
}
