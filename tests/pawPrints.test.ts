import { describe, expect, it } from 'vitest';
import {
  MAX_PAW_PRINTS_PER_HERO,
  PAW_PRINT_LIFETIME_MS,
  PAW_PRINT_SIZE,
  PAW_PRINT_SPACING,
  PAW_PRINT_TRAIL_OFFSET,
  advancePawPrints,
  createPawPrintState,
  getVisiblePawPrints,
  type PawPrintHeroInput,
} from '../src/extras/pawPrints';

const RUBY = '#c62828';
const OCEAN = '#1565c0';

function hero(x: number, y: number, over: Partial<PawPrintHeroInput> = {}): PawPrintHeroInput {
  return { id: 'p1', x, y, cape: RUBY, bitsyTrail: false, ...over };
}

function xs(prints: readonly { x: number }[]): number[] {
  return prints.map((print) => print.x);
}

describe('paw prints', () => {
  it('uses the planned numbers', () => {
    expect(PAW_PRINT_SPACING).toBe(26);
    expect(PAW_PRINT_LIFETIME_MS).toBe(1400);
    expect(MAX_PAW_PRINTS_PER_HERO).toBe(40);
    expect(PAW_PRINT_SIZE).toBe(8);
    expect(PAW_PRINT_TRAIL_OFFSET).toBe(32);
  });

  it('starts empty and only anchors a hero on the first update', () => {
    const state = createPawPrintState();
    expect(state.size).toBe(0);
    expect(getVisiblePawPrints(state, 'p1', 0)).toEqual([]);

    advancePawPrints(state, [hero(300, 200)], 10);

    expect(getVisiblePawPrints(state, 'p1', 10)).toEqual([]);
    expect(state.get('p1')).toMatchObject({ lastX: 300, lastY: 200, distanceSincePrint: 0 });
  });

  it('adds nothing while the hero stands still', () => {
    const state = createPawPrintState();
    for (let now = 0; now <= 1000; now += 100) advancePawPrints(state, [hero(50, 60)], now);

    expect(getVisiblePawPrints(state, 'p1', 1000)).toEqual([]);
  });

  it('adds no new prints after a walking hero stops', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(30, 0)], 10);
    advancePawPrints(state, [hero(30, 0)], 20);
    advancePawPrints(state, [hero(30, 0)], 30);

    expect(getVisiblePawPrints(state, 'p1', 30)).toHaveLength(1);
  });

  // Each print sits 32 px behind the point where its 26 px were completed.
  it('spaces prints along a segment, behind the hero, in the cape colour', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 10);
    advancePawPrints(state, [hero(52, 0)], 20);

    expect(getVisiblePawPrints(state, 'p1', 20)).toEqual([
      { x: -6, y: 0, color: RUBY, createdAt: 20 },
      { x: 20, y: 0, color: RUBY, createdAt: 20 },
    ]);
  });

  it('accumulates short movements and keeps the remainder', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(25, 0)], 1);
    expect(getVisiblePawPrints(state, 'p1', 1)).toEqual([]);

    advancePawPrints(state, [hero(40, 0)], 2);

    expect(xs(getVisiblePawPrints(state, 'p1', 2))).toEqual([-6]);
    expect(state.get('p1')?.distanceSincePrint).toBeCloseTo(14);
  });

  it.each([
    ['right', 26, 0, -6, 0],
    ['left', -26, 0, 6, 0],
    ['down', 0, 26, 0, -6],
    ['up', 0, -26, 0, 6],
  ])('places the print behind a hero walking %s', (_name, toX, toY, printX, printY) => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(toX, toY)], 1);

    const prints = getVisiblePawPrints(state, 'p1', 1);
    expect(prints).toHaveLength(1);
    expect(prints[0].x).toBeCloseTo(printX);
    expect(prints[0].y).toBeCloseTo(printY);
  });

  it('measures diagonal walking along the path', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(30, 40)], 1);

    const prints = getVisiblePawPrints(state, 'p1', 1);
    expect(prints).toHaveLength(1);
    expect(prints[0].x).toBeCloseTo(-3.6);
    expect(prints[0].y).toBeCloseTo(-4.8);
    expect(state.get('p1')?.distanceSincePrint).toBeCloseTo(24);
  });

  it('gives new prints the current cape and leaves old prints as they were', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(26, 0)], 1);
    advancePawPrints(state, [hero(52, 0, { cape: OCEAN })], 2);

    expect(getVisiblePawPrints(state, 'p1', 2).map((print) => print.color)).toEqual([RUBY, OCEAN]);
  });

  it('shows a print until just before 1400 ms and removes it at 1400 ms', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(26, 0)], 100);

    advancePawPrints(state, [hero(26, 0)], 1499);
    expect(getVisiblePawPrints(state, 'p1', 1499)).toHaveLength(1);
    expect(getVisiblePawPrints(state, 'p1', 1500)).toEqual([]);
    expect(state.get('p1')?.prints).toHaveLength(1);

    advancePawPrints(state, [hero(26, 0)], 1500);
    expect(state.get('p1')?.prints).toEqual([]);
  });

  it('hides prints newer than the asked time without changing the state', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(26, 0)], 100);
    const before = structuredClone(state);

    expect(getVisiblePawPrints(state, 'p1', 99)).toEqual([]);
    expect(getVisiblePawPrints(state, 'p1', 5000)).toEqual([]);
    expect(getVisiblePawPrints(state, 'nobody', 100)).toEqual([]);
    expect(state).toEqual(before);
  });

  it('keeps only the newest 40 prints per hero', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0), hero(0, 100, { id: 'p2' })], 0);
    for (let step = 1; step <= 45; step += 1) {
      advancePawPrints(state, [hero(step * 26, 0), hero(step * 26, 100, { id: 'p2' })], step);
    }

    const newest = Array.from({ length: 40 }, (_, index) => (index + 6) * 26 - 32);
    expect(xs(getVisiblePawPrints(state, 'p1', 45))).toEqual(newest);
    expect(xs(getVisiblePawPrints(state, 'p2', 45))).toEqual(newest);
  });

  it('tracks each hero on its own', () => {
    const state = createPawPrintState();
    const still = hero(500, 300, { id: 'p2', cape: OCEAN });
    advancePawPrints(state, [hero(0, 0), still], 0);
    advancePawPrints(state, [hero(26, 0), still], 1);

    expect(getVisiblePawPrints(state, 'p1', 1)).toHaveLength(1);
    expect(getVisiblePawPrints(state, 'p2', 1)).toEqual([]);
  });

  it('removes an absent hero and anchors it afresh when it returns', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(26, 0)], 1);
    advancePawPrints(state, [], 2);
    expect(state.has('p1')).toBe(false);

    advancePawPrints(state, [hero(400, 0)], 3);

    expect(getVisiblePawPrints(state, 'p1', 3)).toEqual([]);
  });

  it('adds nothing during the Bitsy trail and builds no backlog', () => {
    const state = createPawPrintState();
    advancePawPrints(state, [hero(0, 0)], 0);
    advancePawPrints(state, [hero(20, 0)], 1);
    advancePawPrints(state, [hero(200, 0, { bitsyTrail: true })], 2);

    expect(getVisiblePawPrints(state, 'p1', 2)).toEqual([]);
    expect(state.get('p1')).toMatchObject({ lastX: 200, lastY: 0, distanceSincePrint: 0 });

    advancePawPrints(state, [hero(225, 0)], 3);
    expect(getVisiblePawPrints(state, 'p1', 3)).toEqual([]);
    advancePawPrints(state, [hero(226, 0)], 4);
    expect(xs(getVisiblePawPrints(state, 'p1', 4))).toEqual([194]);
  });

  it('only reads the heroes it is given', () => {
    const state = createPawPrintState();
    const first = Object.freeze(hero(0, 0));
    const second = Object.freeze(hero(52, 0));

    advancePawPrints(state, Object.freeze([first]), 0);
    advancePawPrints(state, Object.freeze([second]), 1);

    expect(first).toEqual(hero(0, 0));
    expect(second).toEqual(hero(52, 0));
  });
});
