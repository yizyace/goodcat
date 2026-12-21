export type HeroName = "Sparks" | "Ginny" | "Buddy" | "Bitsy" | "Luna";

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
