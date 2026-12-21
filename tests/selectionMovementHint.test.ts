import { describe, expect, it } from "vitest";
import { getSelectionMovementHint } from "../src/selectionMovementHint";
import type { SelectionPhase } from "../src/selectionMovementHint";

describe("getSelectionMovementHint", () => {
  const p1 = {
    player: "P1",
    keys: ["←", "↑", "↓", "→"],
    text: "Gameplay movement: P1 uses arrow keys",
  };

  it.each<SelectionPhase>(["solo", "coop-first"])("%s shows P1 arrow keys", (phase) => {
    const h = getSelectionMovementHint(phase);
    expect(h.player).toBe("P1");
    expect([...h.keys]).toEqual(p1.keys);
    expect(h.text).toBe(p1.text);
  });

  it("coop-second shows P2 WASD", () => {
    const h = getSelectionMovementHint("coop-second");
    expect(h.player).toBe("P2");
    expect([...h.keys]).toEqual(["W", "A", "S", "D"]);
    expect(h.text).toBe("Gameplay movement: P2 uses WASD");
  });

  it("is deterministic across repeated calls and phase changes (back navigation / new session)", () => {
    const seq: SelectionPhase[] = ["coop-first", "coop-second", "coop-first", "solo", "coop-second"];
    const players = seq.map((p) => getSelectionMovementHint(p).player);
    expect(players).toEqual(["P1", "P2", "P1", "P1", "P2"]);
    expect(getSelectionMovementHint("solo")).toEqual(getSelectionMovementHint("solo"));
  });

  it("describes gameplay movement, not menu navigation", () => {
    for (const p of ["solo", "coop-first", "coop-second"] as SelectionPhase[]) {
      const t = getSelectionMovementHint(p).text;
      expect(t).toMatch(/^Gameplay movement:/);
      expect(t.toLowerCase()).not.toContain("menu");
    }
  });
});
