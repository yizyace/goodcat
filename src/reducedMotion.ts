export type MotionPreference = "reduce" | "full";
export type MotionPreferenceListener = (preference: MotionPreference) => void;

type MotionQuery = MediaQueryList & {
  addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
  removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
};

export function getMotionPreference(
  media: Pick<Window, "matchMedia"> | undefined =
    typeof window === "undefined" ? undefined : window
): MotionPreference {
  try {
    return media?.matchMedia("(prefers-reduced-motion: reduce)").matches ? "reduce" : "full";
  } catch {
    return "full";
  }
}

export function subscribeToMotionPreference(
  listener: MotionPreferenceListener,
  media: Pick<Window, "matchMedia"> | undefined =
    typeof window === "undefined" ? undefined : window
): () => void {
  let query: MotionQuery;
  let initial: MotionPreference;
  try {
    if (!media || typeof media.matchMedia !== "function") throw new Error("matchMedia unavailable");
    const result = media.matchMedia("(prefers-reduced-motion: reduce)") as MotionQuery | null;
    if (!result) throw new Error("invalid media query");
    query = result;
    initial = query.matches ? "reduce" : "full";
  } catch {
    listener("full");
    return () => {};
  }

  const update = (event: MediaQueryListEvent) => listener(event.matches ? "reduce" : "full");
  try {
    if (typeof query.addEventListener === "function") query.addEventListener("change", update);
    else if (typeof query.addListener === "function") query.addListener(update);
    else throw new Error("media query listeners unavailable");
  } catch {
    listener("full");
    return () => {};
  }
  listener(initial);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    try {
      if (typeof query.removeEventListener === "function") query.removeEventListener("change", update);
      else query.removeListener?.(update);
    } catch { /* teardown is best effort */ }
  };
}
