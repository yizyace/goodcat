export type PlayerCount = 1 | 2;
export type GuidePage = 1 | 2;
export type GuideAction = "page" | "open" | "close" | "ignore" | "none";
export interface GuideState { screen: "title" | "guide" | "playing" | "paused"; playerCount: PlayerCount; highlightedPlayerCount: PlayerCount; page?: GuidePage }
export function handleGuideKey(state: GuideState, key: string, repeat: boolean): { action: GuideAction; state: GuideState } {
  const k = key.toLowerCase();
  if (state.screen === "guide") {
    if (repeat) return { action: "ignore", state };
    if (k === "h" || k === "escape") {
      const { page, ...rest } = state;
      return { action: "close", state: { ...rest, screen: "title" } };
    }
    const page = state.page ?? 1;
    if (page === 1 && (k === "right" || k === "arrowright")) {
      return { action: "page", state: { ...state, page: 2 } };
    }
    if (page === 2 && (k === "left" || k === "arrowleft")) {
      return { action: "page", state: { ...state, page: 1 } };
    }
    return { action: "ignore", state };
  }
  if (state.screen === "title" && k === "h" && !repeat) return { action: "open", state: { ...state, screen: "guide", page: 1 } };
  return { action: "none", state };
}
