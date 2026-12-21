import { describe, expect, it } from 'vitest';
import {
  PLAYER_MARKERS,
  placePlayerMarker,
  type MarkerPlacementInput,
} from '../src/playerMarker';

const base: MarkerPlacementInput = {
  playerX: 100,
  playerY: 200,
  playerWidth: 40,
  playerHeight: 50,
  viewportWidth: 800,
  viewportHeight: 600,
  labelWidth: 24,
  markerSize: 12,
  gap: 6,
  margin: 8,
};
const withInput = (o: Partial<MarkerPlacementInput>): MarkerPlacementInput => ({ ...base, ...o });

describe('PLAYER_MARKERS slot mapping', () => {
  it('maps slot 1 to P1 circle and slot 2 to P2 triangle', () => {
    expect(PLAYER_MARKERS[1].label).toBe('P1');
    expect(PLAYER_MARKERS[1].shape).toBe('circle');
    expect(PLAYER_MARKERS[2].label).toBe('P2');
    expect(PLAYER_MARKERS[2].shape).toBe('triangle');
  });
  it('has distinct shapes and non-empty fill/outline', () => {
    expect(PLAYER_MARKERS[1].shape).not.toBe(PLAYER_MARKERS[2].shape);
    for (const slot of [1, 2] as const) {
      expect(PLAYER_MARKERS[slot].fill.length).toBeGreaterThan(0);
      expect(PLAYER_MARKERS[slot].outline.length).toBeGreaterThan(0);
      expect(PLAYER_MARKERS[slot].fill).not.toBe(PLAYER_MARKERS[slot].outline);
    }
  });
  it('is unaffected by placement geometry, including power-expanded bounds', () => {
    const before = JSON.stringify(PLAYER_MARKERS);
    placePlayerMarker(base);
    placePlayerMarker(withInput({ playerX: 740, playerWidth: 80, playerHeight: 100 }));
    placePlayerMarker(withInput({ playerX: -30 }));
    expect(JSON.stringify(PLAYER_MARKERS)).toBe(before);
    expect(PLAYER_MARKERS[1].shape).toBe('circle');
    expect(PLAYER_MARKERS[2].shape).toBe('triangle');
  });
});

describe('placePlayerMarker', () => {
  it('example 1: places on the right', () => {
    expect(placePlayerMarker(base)).toEqual({ x: 146, y: 219, width: 42, height: 12, side: 'right' });
  });
  it('example 2: falls back to the left near the right edge', () => {
    expect(placePlayerMarker(withInput({ playerX: 740 }))).toEqual({ x: 692, y: 219, width: 42, height: 12, side: 'left' });
  });
  it('places on the right near the left edge', () => {
    expect(placePlayerMarker(withInput({ playerX: 2 }))).toEqual({ x: 48, y: 219, width: 42, height: 12, side: 'right' });
  });
  it('centers on power-expanded bounds', () => {
    expect(placePlayerMarker(withInput({ playerWidth: 80, playerHeight: 100 }))).toEqual({
      x: 186, y: 244, width: 42, height: 12, side: 'right',
    });
  });
  it('clamps y to the top margin', () => {
    const p = placePlayerMarker(withInput({ playerY: 0, playerHeight: 10 }));
    expect(p?.y).toBe(8);
  });
  it('clamps y to the bottom margin', () => {
    const p = placePlayerMarker(withInput({ playerY: 590, playerHeight: 10 }));
    expect(p?.y).toBe(580);
  });
  it('clamps x on the right when a player is partially off the left edge', () => {
    expect(placePlayerMarker(withInput({ playerX: -200 }))).toEqual({ x: 8, y: 219, width: 42, height: 12, side: 'right' });
  });
  it('clamps x on the left when a player is partially off the right edge', () => {
    expect(placePlayerMarker(withInput({ playerX: 900 }))).toEqual({ x: 750, y: 219, width: 42, height: 12, side: 'left' });
  });
  it('accepts zero gap and zero margin', () => {
    expect(placePlayerMarker(withInput({ gap: 0, margin: 0 }))).toEqual({ x: 140, y: 219, width: 36, height: 12, side: 'right' });
  });
  it('never overlaps the player and keeps the group inside margins', () => {
    for (let x = -100; x <= 900; x += 7) {
      const p = placePlayerMarker(withInput({ playerX: x }));
      if (!p) continue;
      expect(p.x).toBeGreaterThanOrEqual(8);
      expect(p.x + p.width).toBeLessThanOrEqual(792);
      expect(p.y).toBeGreaterThanOrEqual(8);
      expect(p.y + p.height).toBeLessThanOrEqual(592);
      const clearOfPlayer = p.x + p.width + 6 <= x || p.x >= x + 40 + 6;
      expect(clearOfPlayer).toBe(true);
    }
  });
  it('returns null when no side has gap clearance', () => {
    expect(placePlayerMarker(withInput({ viewportWidth: 100, playerX: 20, playerWidth: 60 }))).toBeNull();
  });
  it('returns null when the viewport cannot contain the group', () => {
    expect(placePlayerMarker(withInput({ viewportWidth: 57 }))).toBeNull();
    expect(placePlayerMarker(withInput({ viewportHeight: 27 }))).toBeNull();
  });
  it('returns null for invalid geometry', () => {
    const bad: Partial<MarkerPlacementInput>[] = [
      { playerX: NaN }, { playerY: Infinity }, { playerWidth: 0 }, { playerHeight: -1 },
      { viewportWidth: 0 }, { viewportHeight: -5 }, { labelWidth: 0 }, { markerSize: 0 },
      { gap: -1 }, { margin: -1 }, { labelWidth: NaN },
    ];
    for (const o of bad) expect(placePlayerMarker(withInput(o))).toBeNull();
  });
  it('is deterministic and does not mutate input', () => {
    const input = withInput({});
    const copy = { ...input };
    expect(placePlayerMarker(input)).toEqual(placePlayerMarker(input));
    expect(input).toEqual(copy);
  });
});
