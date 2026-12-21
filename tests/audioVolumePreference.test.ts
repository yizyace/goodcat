import { describe, expect, it } from 'vitest';
import {
  AUDIO_VOLUME_STORAGE_KEYS,
  DEFAULT_AUDIO_VOLUME_LEVELS,
  adjustAudioVolume,
  normalizeAudioVolume,
  readAudioVolumeLevels,
  writeAudioVolumeLevels,
} from '../src/audioVolumePreference';

const store = (init: Record<string, string> = {}) => {
  const data = { ...init };
  return {
    data,
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
  };
};
const M = 'goodcat.musicVolume';
const E = 'goodcat.effectsVolume';

describe('constants', () => {
  it('defaults and keys', () => {
    expect(DEFAULT_AUDIO_VOLUME_LEVELS).toEqual({ music: 100, effects: 100 });
    expect(AUDIO_VOLUME_STORAGE_KEYS).toEqual({ music: M, effects: E });
  });
});

describe('normalizeAudioVolume', () => {
  it.each([
    [0, 0], [100, 100], [55, 55], [49.6, 50], [-5, 0], [150, 100], [99.4, 99],
  ])('%s -> %s', (i, o) => expect(normalizeAudioVolume(i)).toBe(o));
  it.each([NaN, Infinity, -Infinity, '50', null, undefined, {}, true])('invalid %s -> 100', (v) =>
    expect(normalizeAudioVolume(v)).toBe(100));
});

describe('readAudioVolumeLevels', () => {
  it('reads canonical values', () => {
    expect(readAudioVolumeLevels(store({ [M]: '0', [E]: '100' }))).toEqual({ music: 0, effects: 100 });
    expect(readAudioVolumeLevels(store({ [M]: '90', [E]: '40' }))).toEqual({ music: 90, effects: 40 });
  });
  it('defaults when missing', () => {
    expect(readAudioVolumeLevels(store())).toEqual({ music: 100, effects: 100 });
  });
  it.each(['007', '08', ' 50', '50 ', '', '-10', '+50', '5.5', '50.0', '101', '1000', 'abc', '1e1', '0x10', 'NaN'])(
    'invalid %j defaults only that key',
    (bad) => {
      expect(readAudioVolumeLevels(store({ [M]: bad, [E]: '40' }))).toEqual({ music: 100, effects: 40 });
      expect(readAudioVolumeLevels(store({ [M]: '30', [E]: bad }))).toEqual({ music: 30, effects: 100 });
    },
  );
  it('handles throwing storage', () => {
    const s = { getItem: () => { throw new Error('denied'); } };
    expect(readAudioVolumeLevels(s)).toEqual({ music: 100, effects: 100 });
  });
});

describe('writeAudioVolumeLevels', () => {
  it('writes decimal strings under both keys', () => {
    const s = store();
    writeAudioVolumeLevels({ music: 90, effects: 40 }, s);
    expect(s.data).toEqual({ [M]: '90', [E]: '40' });
  });
  it('normalizes values', () => {
    const s = store();
    writeAudioVolumeLevels({ music: 150, effects: -3 }, s);
    expect(s.data).toEqual({ [M]: '100', [E]: '0' });
  });
  it('does not throw and still writes other key on error', () => {
    const data: Record<string, string> = {};
    const s = { setItem: (k: string, v: string) => { if (k === M) throw new Error('quota'); data[k] = v; } };
    expect(() => writeAudioVolumeLevels({ music: 10, effects: 20 }, s)).not.toThrow();
    expect(() => writeAudioVolumeLevels({ music: 10, effects: 20 }, { setItem: () => { throw new Error('x'); } })).not.toThrow();
  });
  it('leaves unrelated keys alone and round-trips', () => {
    const s = store({ other: 'keep' });
    writeAudioVolumeLevels({ music: 70, effects: 0 }, s);
    expect(s.data.other).toBe('keep');
    expect(readAudioVolumeLevels(s)).toEqual({ music: 70, effects: 0 });
  });
});

describe('adjustAudioVolume', () => {
  it('adjusts music and preserves effects', () => {
    expect(adjustAudioVolume({ music: 100, effects: 40 }, 'music', -10)).toEqual({ music: 90, effects: 40 });
  });
  it('adjusts effects and preserves music', () => {
    expect(adjustAudioVolume({ music: 30, effects: 40 }, 'effects', 10)).toEqual({ music: 30, effects: 50 });
  });
  it('clamps at bounds', () => {
    expect(adjustAudioVolume({ music: 100, effects: 0 }, 'music', 10)).toEqual({ music: 100, effects: 0 });
    expect(adjustAudioVolume({ music: 100, effects: 0 }, 'effects', -10)).toEqual({ music: 100, effects: 0 });
  });
  it('is immutable', () => {
    const l = { music: 50, effects: 50 };
    const r = adjustAudioVolume(l, 'music', 10);
    expect(r).not.toBe(l);
    expect(l).toEqual({ music: 50, effects: 50 });
  });
  it('walks 100 down to 0 in 10 steps', () => {
    let l = { music: 100, effects: 100 };
    for (let i = 0; i < 10; i++) l = adjustAudioVolume(l, 'music', -10);
    expect(l.music).toBe(0);
  });
});
