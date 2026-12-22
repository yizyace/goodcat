export type PlayerCount = 1 | 2;
export type GuideAction = "open" | "page" | "close" | "ignore" | "none";
export interface GuideState { screen: "title" | "guide" | "playing" | "paused"; playerCount: PlayerCount; highlightedPlayerCount: PlayerCount; page?: 1 | 2 }
export function handleGuideKey(state: GuideState, key: string, repeat: boolean): { action: GuideAction; state: GuideState } {
  const k = key.toLowerCase();
  if (state.screen === "guide") {
    if (repeat) return { action: "ignore", state };
    if (k === "h" || k === "escape") {
      const { playerCount, highlightedPlayerCount } = state;
      return { action: "close", state: { screen: "title", playerCount, highlightedPlayerCount } };
    }
    const page = state.page ?? 1;
    if (page === 1 && k === "arrowright") return { action: "page", state: { ...state, page: 2 } };
    if (page === 2 && k === "arrowleft") return { action: "page", state: { ...state, page: 1 } };
    return { action: "ignore", state };
  }
  if (state.screen === "title" && k === "h" && !repeat) return { action: "open", state: { ...state, screen: "guide", page: 1 } };
  return { action: "none", state };
}
