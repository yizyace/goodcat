import { describe, expect, it, vi } from 'vitest';
import {
  STICKER_ALBUM_ENTRIES,
  drawStickerAlbum,
  readEarnedStickers,
  type StickerAlbumCanvas,
  type StickerAlbumEntry,
} from '../src/extras/stickerAlbum';

const RESCUE = { key: 'goodcat.sticker.01', number: '01', name: 'Rescue Star' };
const TEAMWORK = { key: 'goodcat.sticker.02', number: '02', name: 'Teamwork Star' };
const HERO = { key: 'goodcat.sticker.03', number: '03', name: 'Hero Buddy' };
const ALL = [RESCUE, TEAMWORK, HERO];

const storageWith = (values: Record<string, string>) => ({
  getItem: (key: string): string | null => (Object.hasOwn(values, key) ? values[key]! : null),
});

type Style = { fillStyle: string; font: string; textAlign: string; textBaseline: string };
type Call =
  | ({ op: 'fillRect'; args: number[] } & Style)
  | ({ op: 'fillText'; text: string; x: number; y: number } & Style)
  | { op: 'save' | 'restore' };

const CALLER_STYLE: Style = { fillStyle: '#123456', font: '10px serif', textAlign: 'left', textBaseline: 'alphabetic' };

function recordingCanvas() {
  const calls: Call[] = [];
  const stack: Style[] = [];
  const ctx = {
    ...CALLER_STYLE,
    save() { calls.push({ op: 'save' }); stack.push(style()); },
    restore() { calls.push({ op: 'restore' }); Object.assign(ctx, stack.pop()); },
    fillRect(...args: number[]) { calls.push({ op: 'fillRect', args, ...style() }); },
    fillText(text: string, x: number, y: number) { calls.push({ op: 'fillText', text, x, y, ...style() }); },
  };
  function style(): Style {
    const { fillStyle, font, textAlign, textBaseline } = ctx;
    return { fillStyle, font, textAlign, textBaseline };
  }
  const draw = (stickers: readonly StickerAlbumEntry[]) =>
    drawStickerAlbum(ctx as unknown as StickerAlbumCanvas, stickers);
  const texts = () => calls.flatMap((c) => (c.op === 'fillText' ? [c] : []));
  return { ctx, calls, stack, style, draw, texts };
}

describe('STICKER_ALBUM_ENTRIES', () => {
  it('lists the three stickers in number order', () => {
    expect(STICKER_ALBUM_ENTRIES).toEqual(ALL);
  });
});

describe('readEarnedStickers', () => {
  const subsets = [[], [RESCUE], [TEAMWORK], [HERO], [RESCUE, TEAMWORK], [RESCUE, HERO], [TEAMWORK, HERO], ALL];

  it.each(subsets.map((s) => [s.map((e) => e.number).join('+') || 'none', s] as const))(
    'returns exactly the earned stickers, in number order: %s',
    (_label, earned) => {
      // Insert in reverse so the order cannot come from the stored data.
      const values = Object.fromEntries([...earned].reverse().map((e) => [e.key, 'yes']));
      expect(readEarnedStickers(storageWith(values))).toEqual(earned);
    },
  );

  it.each(['', 'no', 'true', '1', 'YES', 'Yes', ' yes', 'yes ', '"yes"'])(
    'does not count the stored value %j as earned',
    (value) => {
      const storage = storageWith({ [RESCUE.key]: value, [TEAMWORK.key]: 'yes' });
      expect(readEarnedStickers(storage)).toEqual([TEAMWORK]);
    },
  );

  it('ignores keys that are not recognized stickers', () => {
    const storage = storageWith({ 'goodcat.sticker.04': 'yes', 'goodcat.sticker.1': 'yes', 'goodcat.heroesPlayed': 'yes' });
    expect(readEarnedStickers(storage)).toEqual([]);
  });

  it('returns no stickers without storage', () => {
    expect(readEarnedStickers(null)).toEqual([]);
  });

  it.each(ALL.map((e) => e.key))('returns no stickers when reading %s throws', (badKey) => {
    const storage = {
      getItem: (key: string) => {
        if (key === badKey) throw new Error('SecurityError');
        return 'yes';
      },
    };
    expect(readEarnedStickers(storage)).toEqual([]);
  });

  it('returns a fresh array and leaves the entry list alone', () => {
    const storage = storageWith(Object.fromEntries(ALL.map((e) => [e.key, 'yes'])));
    const first = readEarnedStickers(storage);
    expect(first).not.toBe(STICKER_ALBUM_ENTRIES);
    first.length = 0;
    expect(readEarnedStickers(storage)).toEqual(ALL);
    expect(STICKER_ALBUM_ENTRIES).toEqual(ALL);
  });

  it('never changes storage', () => {
    const storage = { ...storageWith({ [RESCUE.key]: 'yes' }), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() };
    readEarnedStickers(storage);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(storage.clear).not.toHaveBeenCalled();
  });
});

describe('drawStickerAlbum', () => {
  it('leaves the canvas untouched when nothing is earned', () => {
    const c = recordingCanvas();
    c.draw([]);
    expect(c.calls).toEqual([]);
    expect(c.style()).toEqual(CALLER_STYLE);
  });

  it('draws one translucent panel in the upper right, before any text', () => {
    const c = recordingCanvas();
    c.draw(ALL);
    const rects = c.calls.flatMap((call) => (call.op === 'fillRect' ? [call] : []));
    expect(rects).toHaveLength(1);
    expect(rects[0]!.args).toEqual([776, 40, 164, 180]);
    expect(rects[0]!.fillStyle.replace(/\s/g, '')).toBe('rgba(12,18,46,0.82)');
    expect(c.calls.indexOf(rects[0]!)).toBeLessThan(c.calls.findIndex((call) => call.op === 'fillText'));
  });

  it.each([
    ['one sticker', [HERO], ['03 Hero Buddy']],
    ['two stickers', [RESCUE, HERO], ['01 Rescue Star', '03 Hero Buddy']],
    ['all stickers', ALL, ['01 Rescue Star', '02 Teamwork Star', '03 Hero Buddy']],
  ])('writes the heading and only the earned rows for %s', (_label, stickers, rows) => {
    const c = recordingCanvas();
    c.draw(stickers);
    expect(c.texts().map(({ text, x, y }) => ({ text, x, y }))).toEqual([
      { text: 'Stickers', x: 858, y: 62 },
      ...rows.map((text, i) => ({ text, x: 858, y: 92 + 34 * i })),
    ]);
  });

  it('writes every line in centred white bold 16px system-ui', () => {
    const c = recordingCanvas();
    c.draw(ALL);
    expect(c.texts()).toHaveLength(4);
    for (const line of c.texts()) {
      expect(['#fff', '#ffffff', 'white']).toContain(line.fillStyle.toLowerCase());
      expect(line).toMatchObject({ font: 'bold 16px system-ui', textAlign: 'center', textBaseline: 'middle' });
    }
  });

  it('brackets its drawing with save and restore so caller state is restored', () => {
    const c = recordingCanvas();
    c.draw(ALL);
    expect(c.calls[0]).toEqual({ op: 'save' });
    expect(c.calls.at(-1)).toEqual({ op: 'restore' });
    expect(c.stack).toEqual([]);
    expect(c.style()).toEqual(CALLER_STYLE);
  });
});
