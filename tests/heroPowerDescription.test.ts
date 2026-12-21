import { describe, expect, it } from "vitest";
import { CHARACTERS, type Character } from "../src/gameplay";
import { getHeroPowerDescription, getHeroPowerDescriptionById, type HeroName } from "../src/heroPowerDescription";

const HEROES: HeroName[] = ["Sparks", "Ginny", "Buddy", "Bitsy", "Luna"];

const EXPECTED: Record<HeroName, string> = {
  Sparks: "Summons roaming pigs to rescue kittens",
  Ginny: "Claw slashes rescue kittens",
  Buddy: "Grows to extend rescue reach",
  Bitsy: "Speed trail rescues kittens",
  Luna: "Moonlight pulse immediately rescues nearby kittens",
};

const HERO_NAME_BY_ID: Record<Character["id"], HeroName> = {
  sparks: "Sparks",
  ginny: "Ginny",
  buddy: "Buddy",
  bitsy: "Bitsy",
  luna: "Luna",
};

describe("getHeroPowerDescription", () => {
  it.each(HEROES)("returns the approved copy for %s", (hero) => {
    expect(getHeroPowerDescription(hero)).toBe(EXPECTED[hero]);
  });

  it("returns a description for each actual character id", () => {
    for (const character of CHARACTERS) {
      const description = getHeroPowerDescriptionById(character.id);
      expect(description).toBeDefined();
      expect(description.length).toBeGreaterThan(0);
      expect(description).toBe(EXPECTED[HERO_NAME_BY_ID[character.id]]);
    }
  });

  it.each(HEROES)("%s description is a single line, trimmed and non-empty", (hero) => {
    const d = getHeroPowerDescription(hero);
    expect(d.length).toBeGreaterThan(0);
    expect(d).toBe(d.trim());
    expect(d).not.toMatch(/[\r\n]/);
  });

  it("descriptions are distinct and concise", () => {
    const all = HEROES.map(getHeroPowerDescription);
    expect(new Set(all).size).toBe(HEROES.length);
    for (const d of all) expect(d.length).toBeLessThanOrEqual(60);
  });

  it("is deterministic", () => {
    for (const h of HEROES) expect(getHeroPowerDescription(h)).toBe(getHeroPowerDescription(h));
  });
});
