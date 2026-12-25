// A new scoreboard row is dated with the device's calendar day at submission,
// played through the real game. One complete run for each side of UTC.
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, HERO_KEY, restoreGame, SCOREBOARD_KEY } from "./realGame";

type Row = { name: string; score: number; date: string };

const originalZone = process.env.TZ;

afterEach(() => {
  restoreGame();
  // Assigning undefined would store the string "undefined".
  if (originalZone === undefined) delete process.env.TZ;
  else process.env.TZ = originalZone;
});

/** Replaces only the wall clock. The harness keeps control of timers and frames. */
function stubClock(instant: string) {
  const RealDate = Date;
  let now = RealDate.parse(instant);
  class ClockDate extends RealDate {
    constructor(...args: unknown[]) {
      super(...((args.length ? args : [now]) as [number]));
    }
    static override now() { return now; }
  }
  vi.stubGlobal("Date", ClockDate);
  return (next: string) => { now = RealDate.parse(next); };
}

const localDay = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()];
};

/** Ten rows: five far above any run's score and five far below it. */
const FULL_BOARD: Row[] = [
  ...[5, 4, 3, 2, 1].map((n) => ({ name: `HI${n}`, score: n * 1_000_000_000, date: `2025-01-0${n}` })),
  ...[5, 4, 3, 2, 1].map((n) => ({ name: `LO${n}`, score: n, date: `2025-02-0${n}` })),
];
const OTHER_MODE: Row[] = [{ name: "TWO", score: 50, date: "2024-12-31" }];

const cases = [
  {
    where: "an American evening, when UTC is already on the next day",
    zone: "America/Los_Angeles",
    // The run is played the day before it is submitted.
    playedAt: "2026-03-04T20:30:00-08:00",
    submittedAt: "2026-03-05T20:30:00-08:00",
    local: [2026, 3, 5],
    utc: "2026-03-06",
    expected: "2026-03-05",
  },
  {
    where: "a New Zealand morning, when UTC is still on the previous day",
    zone: "Pacific/Auckland",
    playedAt: "2026-04-06T08:30:00+12:00",
    submittedAt: "2026-04-07T08:30:00+12:00",
    local: [2026, 4, 7],
    utc: "2026-04-06",
    expected: "2026-04-07",
  },
];

describe("the date of a new scoreboard row", () => {
  it.each(cases)("is the local day on $where", async ({ zone, playedAt, submittedAt, local, utc, expected }) => {
    process.env.TZ = zone;
    const setClock = stubClock(playedAt);
    const game = await boot({
      [SCOREBOARD_KEY]: JSON.stringify({ p1: FULL_BOARD, p2: OTHER_MODE }),
      [HERO_KEY]: "luna",
    });
    game.start();
    game.finishRun();

    setClock(submittedAt);
    // Guard against a time zone that did not take effect, which would pass blind.
    expect(localDay()).toEqual(local);
    expect(new Date().toISOString().slice(0, 10)).toBe(utc);
    expect(JSON.parse(game.board()!).p1, "nothing is saved before submitting").toEqual(FULL_BOARD);

    game.press("Enter");

    const board: { p1: Row[]; p2: Row[] } = JSON.parse(game.board()!);
    const added = board.p1[5]!;
    expect(added).toEqual({ name: "AAA", score: expect.any(Number), date: expected });
    expect(added.score).toBeGreaterThan(5);
    expect(added.score).toBeLessThan(1_000_000_000);
    // Highest first, still ten long: the lowest row makes room and no old row changes.
    expect(board.p1).toEqual([...FULL_BOARD.slice(0, 5), added, ...FULL_BOARD.slice(5, 9)]);
    expect(board.p2).toEqual(OTHER_MODE);
  });
});
