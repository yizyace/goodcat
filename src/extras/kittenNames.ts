export const KITTEN_NAMES: readonly string[] = [
  "Captain Crumb",
  "Noodlebug",
  "Tuppence",
  "Doorbell",
  "Kazoo",
  "Mothball",
];

export const KITTEN_NAME_RADIUS = 150 as const;

export function isKittenNameVisible(
  kitten: { x: number; y: number },
  heroes: readonly { x: number; y: number }[],
): boolean {
  return heroes.some(hero => Math.hypot(hero.x - kitten.x, hero.y - kitten.y) <= KITTEN_NAME_RADIUS);
}
