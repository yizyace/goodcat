export type PlayerCount = 1 | 2;
export type GuideAction = "open" | "close" | "ignore" | "none";
export type GuideSection = 0 | 1 | 2;
export const GUIDE_LABELS = ["Heroes and powers", "Objectives and gameplay", "Settings and accessibility"] as const;
export interface GuideState { screen: "title" | "guide" | "playing" | "paused"; playerCount: PlayerCount; highlightedPlayerCount: PlayerCount; returnTo?: "paused" }
export function handleGuideKey(state: GuideState, key: string, repeat: boolean): { action: GuideAction; state: GuideState } {
  const k = key.toLowerCase();
  if (state.screen === "guide") {
    if (!repeat && (k === "h" || k === "escape")) {
      const { returnTo, ...guideState } = state;
      return { action: "close", state: { ...guideState, screen: returnTo ?? "title" } };
    }
    return { action: "ignore", state };
  }
  if (state.screen === "title" && k === "h" && !repeat) return { action: "open", state: { ...state, screen: "guide" } };
  if (state.screen === "paused" && k === "h" && !repeat) return { action: "open", state: { ...state, screen: "guide", returnTo: "paused" } };
  return { action: "none", state };
}

export function nextGuideSection(section: GuideSection, action: GuideAction, key: string, repeat: boolean): GuideSection {
  if (action !== "ignore" || repeat) return section;
  const normalized = key.toLowerCase();
  if (normalized === "arrowright" || normalized === "arrowdown") return ((section + 1) % 3) as GuideSection;
  if (normalized === "arrowleft" || normalized === "arrowup") return ((section + 2) % 3) as GuideSection;
  return section;
}

export function guideView(section: GuideSection): { items: ReadonlyArray<{ label: string; active: boolean }>; ordinal: string } {
  return { items: GUIDE_LABELS.map((label, index) => ({ label, active: index === section })), ordinal: `${section + 1}/3` };
}
