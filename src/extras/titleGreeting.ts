export const LINE_INK: "#ffdc75" = "#ffdc75";
export const TITLE_GREETING_Y = 196;
export const MORNING_GREETING = "Rise and purr!";
export const AFTERNOON_GREETING = "Paws up, it is playtime!";
export const EVENING_GREETING = "One more rescue before bed?";

export function getTitleGreeting(hour: number): string {
  if (hour >= 5 && hour <= 11) return MORNING_GREETING;
  if (hour >= 12 && hour <= 17) return AFTERNOON_GREETING;
  return EVENING_GREETING;
}
