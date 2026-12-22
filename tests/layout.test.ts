import { describe, it, expect } from 'vitest';
import { computeLayout, needsScoreRow, scoreFooter, type LayoutInput } from '../src/layout';

const base: LayoutInput = {
  viewportWidth: 960, viewportHeight: 640, canvasWidth: 960, canvasHeight: 640,
  spaceAbove: 0, spaceBelow: 0, desktopThreshold: 700,
};
const L = (o: Partial<LayoutInput>) => computeLayout({ ...base, ...o });

describe('computeLayout', () => {
  it('320x568 scales to 1/3 with outside hints', () => {
    const r = L({ viewportWidth: 320, viewportHeight: 568 });
    expect(r.scale).toBeCloseTo(1 / 3, 10);
    expect(r.canvasCssWidth).toBeCloseTo(320, 8);
    expect(r.canvasCssHeight).toBeCloseTo(640 / 3, 8);
    expect(r.hintMode).toBe('outside');
  });
  it('568x320 landscape scales to 0.5 (480x320)', () => {
    const r = L({ viewportWidth: 568, viewportHeight: 320 });
    expect(r.scale).toBe(0.5);
    expect(r.canvasCssWidth).toBe(480);
    expect(r.canvasCssHeight).toBe(320);
    expect(r.hintMode).toBe('outside');
  });
  it('surrounding space lowers scale deterministically', () => {
    const r = L({ viewportWidth: 568, viewportHeight: 320, spaceAbove: 24, spaceBelow: 40 });
    expect(r.scale).toBeCloseTo(0.4, 10);
    expect(r.canvasCssWidth).toBeCloseTo(384, 8);
    expect(r.canvasCssHeight).toBeCloseTo(256, 8);
  });
  it('desktop 960x640 and 800x600 keep inside hints', () => {
    const a = L({});
    expect(a.scale).toBe(1);
    expect(a.canvasCssWidth).toBe(960);
    expect(a.canvasCssHeight).toBe(640);
    expect(a.hintMode).toBe('inside');
    const b = L({ viewportWidth: 800, viewportHeight: 600 });
    expect(b.hintMode).toBe('inside');
    expect(b.scale).toBeCloseTo(800 / 960, 10);
  });
  it('never upscales', () => {
    expect(L({ viewportWidth: 3000, viewportHeight: 3000 }).scale).toBe(1);
  });
  it('390x844 and 430x932 are width-limited and outside', () => {
    const a = L({ viewportWidth: 390, viewportHeight: 844 });
    expect(a.scale).toBeCloseTo(390 / 960, 10);
    expect(a.hintMode).toBe('outside');
    const b = L({ viewportWidth: 430, viewportHeight: 932 });
    expect(b.scale).toBeCloseTo(430 / 960, 10);
    expect(b.hintMode).toBe('outside');
  });
  it('zero or negative usable height gives scale 0', () => {
    expect(L({ viewportHeight: 100, spaceAbove: 60, spaceBelow: 40 }).scale).toBe(0);
    const r = L({ viewportHeight: 100, spaceAbove: 80, spaceBelow: 80 });
    expect(r.scale).toBe(0);
    expect(r.canvasCssWidth).toBe(0);
    expect(r.canvasCssHeight).toBe(0);
  });
  it('desktop threshold boundary: equal is inside, below is outside', () => {
    expect(L({ viewportWidth: 700 }).hintMode).toBe('inside');
    expect(L({ viewportWidth: 699 }).hintMode).toBe('outside');
  });
  it('hint font is at least 13 CSS px in outside mode', () => {
    for (const [w, h] of [[320, 568], [390, 844], [430, 932], [568, 320]]) {
      const r = L({ viewportWidth: w, viewportHeight: h });
      expect(r.hintMode).toBe('outside');
      expect(r.hintFontSize).toBeGreaterThanOrEqual(13);
    }
  });
  it('is pure and reflows when inputs change (orientation)', () => {
    const p = L({ viewportWidth: 320, viewportHeight: 568 });
    const land = L({ viewportWidth: 568, viewportHeight: 320 });
    expect(land.scale).toBeGreaterThan(p.scale);
    expect(L({ viewportWidth: 320, viewportHeight: 568 })).toEqual(p);
  });
  it('preserves canvas aspect ratio', () => {
    const r = L({ viewportWidth: 390, viewportHeight: 844 });
    expect(r.canvasCssWidth / r.canvasCssHeight).toBeCloseTo(1.5, 10);
  });
});

describe('score clearance', () => {
  it('requires four pixels between digits and the next item', () => {
    expect(needsScoreRow(212, 214)).toBe(true);
    expect(needsScoreRow(210, 214)).toBe(false);
  });

  // CSS pixel fixtures: right edges for normal zero, large zero, normal
  // 315,000 and large 315,000, including overflow beyond the HUD box.
  it.each([
    { width: 1280, height: 800, left: 550, edges: [130, 136, 206, 238] },
    { width: 320, height: 568, left: 204, edges: [86, 90, 140, 164] },
    { width: 568, height: 320, left: 452, edges: [86, 90, 140, 164] },
    { width: 260, height: 568, left: 144, edges: [86, 90, 140, 164] },
  ])('fits counts, header and wrapped help at $width x $height', ({width, height, left, edges}) => {
    edges.forEach((right, index) => {
      const separate = needsScoreRow(right, left);
      expect(separate).toBe(width === 260 && index === 3);
      const phone = width <= 700;
      const scoreBottom = (phone ? 21 : 34) + (index % 2 ? 10 : 0);
      const soundBottom = (separate ? scoreBottom + 4 : 4) + 30;
      const countsTop = Math.max(scoreBottom, soundBottom) + 4;
      const spaceAbove = countsTop + 27 + (phone ? 76 : 8);
      const spaceBelow = phone ? 82 : 56;
      const result = L({viewportWidth: width, viewportHeight: height, spaceAbove, spaceBelow});
      expect(result.canvasCssWidth).toBeLessThanOrEqual(width);
      expect(result.canvasCssHeight).toBeGreaterThan(0);
      expect(spaceAbove + result.canvasCssHeight).toBeLessThanOrEqual(height - spaceBelow);
    });
  });
});

it.each([
  [1280, 800, 550], [390, 844, 274], [844, 390, 330],
  [320, 568, 204], [568, 320, 452], [260, 568, 144],
])('reserves reset and hint space through score changes at %ix%i', (width, height, left) => {
  const phone = width <= 700;
  // Measured-edge fixtures for 0, 5,000, 315,000 and a new round.
  const modes = phone ? [[86, 121, 140, 86], [90, 138, 164, 90]]
    : [[130, 180, 206, 130], [136, 208, 238, 136]];
  for (const edges of modes) {
    expect(edges.map(right => needsScoreRow(right, left))).toEqual(
      [false, false, width === 260 && edges === modes[1], false]);
    for (const right of edges) {
      expect(right).toBeLessThan(width);
      const soundTop = needsScoreRow(right, left) ? 48 : 8;
      if (right + 4 > left) expect(soundTop).toBeGreaterThan(44);
      const countsBottom = Math.max(44, soundTop + 30) + 4 + 30;
      const spaceAbove = countsBottom + (phone ? 94 : 8);
      for (const helpHeight of [0, phone ? 72 : 58]) {
        const helpInset = helpHeight ? helpHeight + (phone ? 2 : 12) : null;
        const { resetBottom, spaceBelow } = scoreFooter(helpInset, 30);
        expect(resetBottom).toBeGreaterThanOrEqual((helpInset ?? 0) + 6);
        const resetTop = height - resetBottom - 30;
        const result = L({ viewportWidth: width, viewportHeight: height, spaceAbove,
          spaceBelow });
        expect(result.canvasCssHeight).toBeGreaterThan(0);
        expect(spaceAbove + result.canvasCssHeight).toBeLessThanOrEqual(resetTop - 8);
      }
    }
  }
});
