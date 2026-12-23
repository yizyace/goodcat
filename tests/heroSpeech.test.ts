import { describe, expect, it } from "vitest";
import {
  BUBBLE_EDGE,
  BUBBLE_FILL,
  HERO_SPEECH_END_MS,
  HERO_SPEECH_LINES,
  HERO_SPEECH_START_MS,
  getHeroSpeech,
  getHeroSpeechBubble,
  isHeroSpeechVisible,
  separateHeroSpeechBubbles,
} from "../src/extras/heroSpeech";

const LINES = {
  sparks: "Piggies, roll out!",
  ginny: "Claws out, manners on!",
  buddy: "Make room, big ball!",
  bitsy: "Catch up if you can!",
  luna: "The moon is on our side!",
} as const;
type Id = keyof typeof LINES;
const IDS = Object.keys(LINES) as Id[];
const CANVAS = { width: 960, height: 640 };
const POSITIONS = [0, 1, 0.5].flatMap((fx) =>
  [0, 1, 0.5].map((fy) => ({ x: fx * CANVAS.width, y: fy * CANVAS.height })),
);

function expectInside(id: Id, x: number, y: number) {
  const b = getHeroSpeechBubble({ id, x, y }, CANVAS);
  expect(b).not.toBeNull();
  if (!b) return;
  expect(b.text).toBe(LINES[id]);
  for (const n of [b.x, b.y, b.width, b.height, b.tailX, b.tailY]) expect(Number.isFinite(n)).toBe(true);
  // Room for the line in 16 px text.
  expect(b.width).toBeGreaterThanOrEqual(b.text.length * 6);
  expect(b.height).toBeGreaterThanOrEqual(16);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(CANVAS.width);
  expect(b.y + b.height).toBeLessThanOrEqual(CANVAS.height);
  expect(b.tailX).toBeGreaterThanOrEqual(0);
  expect(b.tailX).toBeLessThanOrEqual(CANVAS.width);
  expect(b.tailY).toBeGreaterThanOrEqual(0);
  expect(b.tailY).toBeLessThanOrEqual(CANVAS.height);
}

describe("hero speech words and colours", () => {
  it("gives exactly the five heroes their own lines", () => {
    expect(HERO_SPEECH_LINES).toEqual(LINES);
    expect(new Set(Object.values(HERO_SPEECH_LINES)).size).toBe(5);
  });

  it.each(IDS)("returns the same line for %s every time", (id) => {
    expect(getHeroSpeech(id)).toBe(LINES[id]);
    expect(getHeroSpeech(id)).toBe(LINES[id]);
  });

  it("uses the shared bubble colours", () => {
    expect(BUBBLE_FILL).toBe("#c8f7ff");
    expect(BUBBLE_EDGE).toBe("#005a70");
  });
});

describe("hero speech timing", () => {
  it("runs from 2400 ms to 5000 ms", () => {
    expect(HERO_SPEECH_START_MS).toBe(2400);
    expect(HERO_SPEECH_END_MS).toBe(5000);
  });

  it.each([
    [0, false],
    [2399, false],
    [2400, true],
    [4999, true],
    [5000, false],
    [60000, false],
    [-1, false],
    [NaN, false],
    [Infinity, false],
    [-Infinity, false],
  ])("at %s ms visible is %s", (ms, visible) => {
    expect(isHeroSpeechVisible(ms)).toBe(visible);
  });
});

describe("hero speech bubble geometry", () => {
  it.each(IDS)("keeps the %s bubble and tail inside at the centre, edges and corners", (id) => {
    for (const p of POSITIONS) expectInside(id, p.x, p.y);
  });

  it.each(IDS)("puts the %s bubble next to, not over, a hero in open space", (id) => {
    const hero = { id, x: 480, y: 320 };
    const b = getHeroSpeechBubble(hero, CANVAS)!;
    expect(b).not.toBeNull();
    const dx = Math.max(b.x - hero.x, 0, hero.x - (b.x + b.width));
    const dy = Math.max(b.y - hero.y, 0, hero.y - (b.y + b.height));
    const gap = Math.hypot(dx, dy);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThanOrEqual(80);
    expect(Math.hypot(b.tailX - hero.x, b.tailY - hero.y)).toBeLessThanOrEqual(80);
  });

  it("moves with the hero", () => {
    const a = getHeroSpeechBubble({ id: "sparks", x: 300, y: 300 }, CANVAS)!;
    const b = getHeroSpeechBubble({ id: "sparks", x: 400, y: 350 }, CANVAS)!;
    expect([b.x - a.x, b.y - a.y, b.tailX - a.tailX, b.tailY - a.tailY]).toEqual([100, 50, 100, 50]);
  });

  it("separates two close heroes' speech bubbles", () => {
    const first = getHeroSpeechBubble({ id: "sparks", x: 480, y: 320 }, CANVAS)!;
    const second = getHeroSpeechBubble({ id: "ginny", x: 485, y: 322 }, CANVAS)!;
    const [a, b] = separateHeroSpeechBubbles([first, second], CANVAS);
    expect(b.y).toBeGreaterThan(a.y + a.height);
    expect(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y).toBe(false);
    expect([a, b]).toEqual(expect.arrayContaining([expect.objectContaining({ text: LINES.sparks }), expect.objectContaining({ text: LINES.ginny })]));
  });

  it("is deterministic and leaves the hero and canvas unchanged", () => {
    const hero = Object.freeze({ id: "luna" as const, x: 950, y: 5 });
    const canvas = Object.freeze({ ...CANVAS });
    expect(getHeroSpeechBubble(hero, canvas)).toEqual(getHeroSpeechBubble(hero, canvas));
    expect(hero).toEqual({ id: "luna", x: 950, y: 5 });
    expect(canvas).toEqual(CANVAS);
  });

  it.each([
    ["NaN x", { id: "sparks", x: NaN, y: 1 }],
    ["NaN y", { id: "sparks", x: 1, y: NaN }],
    ["infinite x", { id: "sparks", x: Infinity, y: 1 }],
    ["infinite y", { id: "sparks", x: 1, y: -Infinity }],
    ["missing position", { id: "sparks" }],
    ["unknown id", { id: "puppy", x: 1, y: 1 }],
    ["null hero", null],
    ["undefined hero", undefined],
  ])("returns null for a %s", (_label, hero) => {
    expect(getHeroSpeechBubble(hero as never, CANVAS)).toBeNull();
  });

  it.each([
    ["zero", { width: 0, height: 0 }],
    ["negative", { width: -960, height: -640 }],
    ["tiny", { width: 10, height: 10 }],
    ["too narrow", { width: 40, height: 640 }],
    ["too low", { width: 960, height: 10 }],
    ["NaN width", { width: NaN, height: 640 }],
    ["infinite height", { width: 960, height: Infinity }],
  ])("returns null for a %s canvas", (_label, canvas) => {
    expect(getHeroSpeechBubble({ id: "luna", x: 5, y: 5 }, canvas)).toBeNull();
  });
});
