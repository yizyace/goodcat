export type AudioChannel = 'music' | 'effects';
export interface AudioVolumeLevels { music: number; effects: number }
export const DEFAULT_AUDIO_VOLUME_LEVELS: Readonly<AudioVolumeLevels> = Object.freeze({ music: 100, effects: 100 });
export const AUDIO_VOLUME_STORAGE_KEYS: Readonly<Record<AudioChannel, string>> = Object.freeze({ music: 'goodcat.musicVolume', effects: 'goodcat.effectsVolume' });

export function normalizeAudioVolume(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 100;
}
function parseStored(value: string | null): number {
  if (value === null || !/^(0|[1-9][0-9]*)$/.test(value)) return 100;
  const n = Number(value);
  return Number.isSafeInteger(n) && n <= 100 ? n : 100;
}
export function readAudioVolumeLevels(storage?: Pick<Storage, 'getItem'>): AudioVolumeLevels {
  try {
    const s = storage ?? globalThis.localStorage;
    return { music: parseStored(s.getItem(AUDIO_VOLUME_STORAGE_KEYS.music)), effects: parseStored(s.getItem(AUDIO_VOLUME_STORAGE_KEYS.effects)) };
  } catch { return { ...DEFAULT_AUDIO_VOLUME_LEVELS }; }
}
export function writeAudioVolumeLevels(levels: AudioVolumeLevels, storage?: Pick<Storage, 'setItem'>): void {
  const values: AudioVolumeLevels = { music: normalizeAudioVolume(levels.music), effects: normalizeAudioVolume(levels.effects) };
  for (const channel of ['music', 'effects'] as const) { try { (storage ?? globalThis.localStorage).setItem(AUDIO_VOLUME_STORAGE_KEYS[channel], String(values[channel])); } catch { /* unavailable storage */ } }
}
export function adjustAudioVolume(levels: AudioVolumeLevels, channel: AudioChannel, delta: -10 | 10): AudioVolumeLevels {
  return { ...levels, [channel]: Math.max(0, Math.min(100, normalizeAudioVolume(levels[channel]) + delta)) };
}
