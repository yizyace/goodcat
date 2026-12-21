export type Character = {
  id: "sparks" | "ginny" | "buddy" | "bitsy" | "luna";
  name: string;
  fur: string;
  suit: string;
  mask: string;
  cape: string;
  emblem: string;
  innerEar: string;
  whisker: string;
};

export type Controls = { up: string[]; down: string[]; left: string[]; right: string[] };
export const ARROW_CONTROLS: Controls = { up: ["arrowup"], down: ["arrowdown"], left: ["arrowleft"], right: ["arrowright"] };
export const WASD_CONTROLS: Controls = { up: ["w"], down: ["s"], left: ["a"], right: ["d"] };

export const GAMEPLAY_TIMING = {
  powerUpIntervalMs: 30_000,
  powerUpFirstDelayMs: 0,
  moonlightDurationMs: 8_000,
  moonlightRescueRadius: 180,
} as const;
export const MOONLIGHT_RESCUE_RADIUS = GAMEPLAY_TIMING.moonlightRescueRadius;

export const CHARACTERS: Character[] = [
  { id: "sparks", name: "SPARKS", fur: "#ffe066", suit: "#7e57c2", mask: "#ffd54f", cape: "#5e35b1", emblem: "#ffd54f", innerEar: "#ffaecd", whisker: "rgba(0,0,0,0.45)" },
  { id: "ginny", name: "GINNY", fur: "#ffb066", suit: "#ec407a", mask: "#ff8fb1", cape: "#c2185b", emblem: "#ffffff", innerEar: "#ffaecd", whisker: "rgba(0,0,0,0.45)" },
  { id: "buddy", name: "BUDDY", fur: "#ffe0b3", suit: "#ff7043", mask: "#ff5722", cape: "#e64a19", emblem: "#ffeb3b", innerEar: "#ffaecd", whisker: "rgba(0,0,0,0.45)" },
  { id: "bitsy", name: "BITSY", fur: "#ffffff", suit: "#26c6da", mask: "#00acc1", cape: "#0097a7", emblem: "#ffffff", innerEar: "#ffaecd", whisker: "rgba(70,70,70,0.7)" },
  { id: "luna", name: "LUNA", fur: "#aeb4c0", suit: "#172b5c", mask: "#c5ccd8", cape: "#101e45", emblem: "#d9e0eb", innerEar: "#d5a8c0", whisker: "rgba(25,30,45,0.7)" },
];

export type MoonlightKitten = { x: number; y: number; saved: boolean };
export function rescueKittensInRadius(origin: { x: number; y: number }, kittens: MoonlightKitten[], radius = MOONLIGHT_RESCUE_RADIUS): MoonlightKitten[] {
  const rescued: MoonlightKitten[] = [];
  for (const kitten of kittens) {
    if (!kitten.saved && Math.hypot(kitten.x - origin.x, kitten.y - origin.y) <= radius) {
      kitten.saved = true;
      rescued.push(kitten);
    }
  }
  return rescued;
}

export type PowerActivation = { kind: "moonlight" | "existing"; endsAt: number; rescued: MoonlightKitten[] };
export function expireMoonlightPower(power: { kind: "moonlight"; endsAt: number } | null, now: number): boolean {
  return power !== null && now >= power.endsAt;
}
export function activatePower(characterId: string, now: number, kittens: MoonlightKitten[], origin: { x: number; y: number }, existingDurationMs = 0): PowerActivation {
  if (characterId === "luna") return { kind: "moonlight", endsAt: now + GAMEPLAY_TIMING.moonlightDurationMs, rescued: rescueKittensInRadius(origin, kittens) };
  const durations: Record<string, number> = { bitsy: 8_000, ginny: 9_200, buddy: 10_000, sparks: 20_000 };
  return { kind: "existing", endsAt: now + (durations[characterId] ?? existingDurationMs), rescued: [] };
}

export function selectCharacter(mode: 1 | 2, player: 1 | 2, index: number, picked: Character[]): { selected: Character; nextIndex: number; complete: boolean } | null {
  const selected = CHARACTERS[index];
  if (!selected || (mode === 1 && player !== 1) || (player === 2 && mode !== 2) || (player === 2 && picked.some((c) => c.id === selected.id))) return null;
  const complete = mode === 1 || player === 2;
  let nextIndex = (index + 1) % CHARACTERS.length;
  if (!complete && picked.some((c) => c.id === CHARACTERS[nextIndex].id)) nextIndex = (nextIndex + 1) % CHARACTERS.length;
  return { selected, nextIndex, complete };
}

export type PauseGameState = {
  mode: 1 | 2;
  paused: boolean;
  players: { x: number; y: number }[];
  score: number;
  powers: { remainingMs: number }[];
};
export type PauseGameInput = { moves: { dx: number; dy: number }[] };

export function createGameplayClock(readWallTime: () => number) {
  let paused = false;
  let pausedAt = 0;
  let pausedTotal = 0;
  return {
    now() {
      const wall = readWallTime();
      return wall - pausedTotal - (paused ? wall - pausedAt : 0);
    },
    setPaused(next: boolean) {
      if (next === paused) return;
      const wall = readWallTime();
      if (next) pausedAt = wall;
      else { pausedTotal += wall - pausedAt; pausedAt = 0; }
      paused = next;
    },
    reset() { paused = false; pausedAt = 0; pausedTotal = 0; },
  };
}

export function advanceGame<S extends PauseGameState>(state: S, input: PauseGameInput, deltaMs: number): S {
  if (state.paused) return state;
  for (let i = 0; i < state.players.length; i++) {
    const move = input.moves[i];
    if (move) {
      state.players[i].x += move.dx;
      state.players[i].y += move.dy;
    }
  }
  state.score = Math.max(0, state.score - deltaMs);
  for (const power of state.powers) power.remainingMs = Math.max(0, power.remainingMs - deltaMs);
  return state;
}

export { createPauseController } from "./game/pause";
