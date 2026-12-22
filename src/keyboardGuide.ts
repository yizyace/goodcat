export type PlayerCount = 1 | 2;
export type GuideAction = "open" | "page" | "close" | "ignore" | "none";
export type GuidePage = 1 | 2;
export type GuideState = {
  playerCount: PlayerCount;
  highlightedPlayerCount: PlayerCount;
} & ({ screen: "title" | "playing" | "paused" } | { screen: "guide"; page: GuidePage });

export function handleGuideKey(state: GuideState, key: string, repeat: boolean): { action: GuideAction; state: GuideState } {
  const k = key.toLowerCase();
  if (state.screen === "guide") {
    if (repeat) return { action: "ignore", state };
    if (k === "h" || k === "escape") {
      const { playerCount, highlightedPlayerCount } = state;
      return { action: "close", state: { screen: "title", playerCount, highlightedPlayerCount } };
    }
    if (state.page === 1 && k === "arrowright") return { action: "page", state: { ...state, page: 2 } };
    if (state.page === 2 && k === "arrowleft") return { action: "page", state: { ...state, page: 1 } };
    return { action: "ignore", state };
  }
  if (state.screen === "title" && k === "h" && !repeat) return { action: "open", state: { ...state, screen: "guide", page: 1 } };
  return { action: "none", state };
}
