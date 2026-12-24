export const KITTEN_SPEECH_LINES: readonly ["Purrlease!", "Mew too!"] = ["Purrlease!", "Mew too!"];
export const KITTEN_SPEECH_INTERVAL_MS = 5000 as const;
export const KITTEN_SPEECH_DURATION_MS = 2500 as const;
export const KITTEN_SPEECH_FILL = "#c8f7ff" as const;
export const KITTEN_SPEECH_EDGE = "#005a70" as const;
export const KITTEN_SPEECH_INK = "#172033" as const;

export type KittenSpeechInput = Readonly<{
  active: boolean;
  paused: boolean;
  deltaMs: number;
  kittens: readonly Readonly<{ id: string; x: number; y: number; saved: boolean }>[];
  players: readonly Readonly<{ x: number; y: number }>[];
}>;
export type KittenSpeechState = Readonly<{ activeMs: number }>;
export type KittenSpeechResult = Readonly<{
  state: KittenSpeechState;
  kittenId: string | null;
  line: "Purrlease!" | "Mew too!" | null;
  visible: boolean;
}>;

export function createKittenSpeechState(): KittenSpeechState {
  return { activeMs: 0 };
}

export function advanceKittenSpeech(state: KittenSpeechState, input: KittenSpeechInput): KittenSpeechResult {
  if (!input.active) return { state: createKittenSpeechState(), kittenId: null, line: null, visible: false };
  const activeMs = input.paused ? state.activeMs : state.activeMs + Math.max(0, input.deltaMs);
  const nextState = input.paused ? state : { activeMs };
  const phase = activeMs % KITTEN_SPEECH_INTERVAL_MS;
  if (phase >= KITTEN_SPEECH_DURATION_MS) return { state: nextState, kittenId: null, line: null, visible: false };
  const kitten = input.kittens.find(candidate => !candidate.saved);
  if (!kitten || input.players.some(player => Math.hypot(player.x - kitten.x, player.y - kitten.y) <= 240)) {
    return { state: nextState, kittenId: null, line: null, visible: false };
  }
  const numericId = Number(kitten.id.replace(/^k/, ""));
  const line = Math.abs(numericId % 2) === 0 ? KITTEN_SPEECH_LINES[0] : KITTEN_SPEECH_LINES[1];
  return { state: nextState, kittenId: kitten.id, line, visible: true };
}
