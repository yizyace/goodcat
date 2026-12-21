export type HeroName = "Sparks" | "Ginny" | "Buddy" | "Bitsy" | "Luna";

const heroNameById = {
  sparks: "Sparks",
  ginny: "Ginny",
  buddy: "Buddy",
  bitsy: "Bitsy",
  luna: "Luna",
} as const satisfies Record<string, HeroName>;

const descriptions: Record<HeroName, string> = {
  Sparks: "Summons roaming pigs to rescue kittens",
  Ginny: "Claw slashes rescue kittens",
  Buddy: "Grows to extend rescue reach",
  Bitsy: "Speed trail rescues kittens",
  Luna: "Moonlight pulse immediately rescues nearby kittens",
};

export function getHeroPowerDescription(hero: HeroName): string {
  return descriptions[hero];
}

export function getHeroPowerDescriptionById(id: keyof typeof heroNameById): string {
  return getHeroPowerDescription(heroNameById[id]);
}
