export type BossSpeechKind = "burglar" | "puppy";

export const BOSS_SPEECH_LINES: Readonly<Record<BossSpeechKind, string>> = {
  burglar: "These paws were never here!",
  puppy: "Beep beep, pram coming!",
};
export const BOSS_SPEECH_RADIUS = 220;
export const BOSS_SPEECH_INTERVAL_MS = 8000;
export const BOSS_SPEECH_DURATION_MS = 2500;
export const BUBBLE_FILL = "#c8f7ff";
export const BUBBLE_EDGE = "#005a70";
export const BUBBLE_INK = "#172033";
export const BUBBLE_FONT_SIZE = 16;

export type BossSpeechState = { startedAt: number | null; nextAt: number };
export type BossSpeechInput = { now: number; kind: BossSpeechKind; distance: number; caught: boolean; paused: boolean };
export type BossSpeechResult = { state: BossSpeechState; bubble: { line: string; startedAt: number } | null };

export function createBossSpeechState(): BossSpeechState {
  return { startedAt: null, nextAt: 0 };
}

export function advanceBossSpeech(state: BossSpeechState, input: BossSpeechInput): BossSpeechResult {
  if (input.caught) return { state: { ...state, startedAt: null }, bubble: null };
  if (input.paused) return { state: { ...state }, bubble: null };

  if (state.startedAt !== null && input.now - state.startedAt < BOSS_SPEECH_DURATION_MS) {
    return { state: { ...state }, bubble: { line: BOSS_SPEECH_LINES[input.kind], startedAt: state.startedAt } };
  }
  if (input.distance <= BOSS_SPEECH_RADIUS && input.now >= state.nextAt) {
    return {
      state: { startedAt: input.now, nextAt: input.now + BOSS_SPEECH_INTERVAL_MS },
      bubble: { line: BOSS_SPEECH_LINES[input.kind], startedAt: input.now },
    };
  }
  return { state: { ...state }, bubble: null };
}
