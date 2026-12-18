import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Board,
  isDone,
  makeBoard,
  press,
  type Run,
  sizeFor,
  splits,
  startRun,
  target,
  zoneTimes,
} from "@/modules/focus/schulte/engine";
import { verdict } from "@/modules/focus/schulte/Schulte";
import {
  DEFAULT_SETUP,
  exportHistory,
  KEEP,
  type Result,
  standing,
  streak,
  useFocus,
  useSaving,
} from "@/modules/focus/schulte/store";

/** Finds every cell in order, `gap` ms apart, and returns the finished run. */
function solve(board: Board, gap = 100): Run {
  let run = startRun(board);
  let at = 0;
  while (!isDone(run)) {
    const want = target(run);
    const index = run.board.cells.findIndex((c) => c.id === want);
    at += gap;
    run = press(run, index, at).run;
  }
  return run;
}

function result(patch: Partial<Result>): Result {
  return {
    id: Math.random().toString(36),
    at: "2026-12-18T09:00:00.000Z",
    mode: "classic",
    size: 5,
    seed: 1,
    durationMs: 30000,
    errors: 0,
    splits: [],
    positions: [],
    ...patch,
  };
}

describe("schulte boards", () => {
  it("deals 1 to 25 on a classic 5 × 5 and finds them from 1 up", () => {
    const board = makeBoard("classic", 5, 42);
    expect(board.cells).toHaveLength(25);
    expect(board.cells.map((c) => Number(c.label)).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 25 }, (_, i) => i + 1),
    );
    expect(board.order[0]).toBe("k1");
    expect(board.order[24]).toBe("k25");
  });

  it("deals the same grid for the same seed and another for another", () => {
    const layout = (seed: number) =>
      makeBoard("classic", 5, seed)
        .cells.map((c) => c.label)
        .join(",");
    expect(layout(7)).toBe(layout(7));
    expect(layout(7)).not.toBe(layout(8));
  });

  it("counts down in reverse", () => {
    const board = makeBoard("reverse", 4, 1);
    expect(board.order[0]).toBe("k16");
    expect(board.order.at(-1)).toBe("k1");
  });

  it("keeps letters to A to Y", () => {
    expect(sizeFor("letters", 7)).toBe(5);
    const board = makeBoard("letters", 7, 3);
    expect(board.size).toBe(5);
    expect(board.order.map((id) => id.slice(1)).join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXY");
  });

  it("keeps sizes from 3 to 7", () => {
    expect(sizeFor("classic", 1)).toBe(3);
    expect(sizeFor("classic", 12)).toBe(7);
  });

  it("deals Gorbov's table as 25 black and 24 red, taken in turn", () => {
    const board = makeBoard("redblack", 3, 5);
    expect(board.size).toBe(7);
    expect(board.cells.filter((c) => c.ink === "plain")).toHaveLength(25);
    expect(board.cells.filter((c) => c.ink === "red")).toHaveLength(24);
    expect(board.order.slice(0, 4)).toEqual(["k1", "r24", "k2", "r23"]);
    expect(board.order.slice(-3)).toEqual(["k24", "r1", "k25"]);
    expect(board.order).toHaveLength(49);
  });
});

describe("schulte runs", () => {
  it("counts a wrong press as a mistake and moves on only on the right one", () => {
    const run = startRun(makeBoard("classic", 3, 9));
    const right = run.board.cells.findIndex((c) => c.id === "k1");
    const wrong = run.board.cells.findIndex((c) => c.id === "k2");
    const missed = press(run, wrong, 50);
    expect(missed.result).toBe("miss");
    expect(missed.run.errors).toBe(1);
    expect(missed.run.step).toBe(0);
    const hit = press(missed.run, right, 120);
    expect(hit.result).toBe("hit");
    expect(hit.run.step).toBe(1);
    expect(hit.run.hits).toEqual([{ at: 120, index: right }]);
  });

  it("ends after the last find and ignores presses after that", () => {
    const run = solve(makeBoard("classic", 3, 4));
    expect(isDone(run)).toBe(true);
    expect(run.hits).toHaveLength(9);
    expect(press(run, 0, 5000)).toEqual({ run, result: "done" });
  });

  it("shuffles a reshuffle grid after each find, the same way for the same seed", () => {
    const board = makeBoard("reshuffle", 4, 11);
    const first = startRun(board);
    const index = first.board.cells.findIndex((c) => c.id === "k1");
    const after = press(first, index, 100).run;
    expect(after.board.cells.map((c) => c.id).sort()).toEqual(board.cells.map((c) => c.id).sort());
    expect(after.board.cells.map((c) => c.id)).not.toEqual(board.cells.map((c) => c.id));
    const again = press(startRun(board), index, 100).run;
    expect(again.board.cells.map((c) => c.id)).toEqual(after.board.cells.map((c) => c.id));
  });

  it("splits times per find and per place on the grid", () => {
    const hits = [
      { at: 400, index: 0 },
      { at: 1000, index: 3 },
      { at: 1300, index: 0 },
    ];
    expect(splits(hits)).toEqual([400, 600, 300]);
    expect(zoneTimes(hits, 2)).toEqual([350, null, null, 600]);
  });
});

describe("schulte history", () => {
  beforeEach(() => useFocus.setState({ results: [] }));

  it("compares a table only with tables of the same kind", () => {
    const results = [
      result({ durationMs: 30000 }),
      result({ durationMs: 25000 }),
      result({ durationMs: 10000, size: 4 }),
      result({ durationMs: 9000, mode: "reverse" }),
    ];
    const classic = { mode: "classic", size: 5 } as const;
    expect(standing(results, classic)).toEqual({ best: 25000, recent: 27500, count: 2 });
    expect(standing([], classic)).toEqual({ best: null, recent: null, count: 0 });
  });

  it("keeps easy times apart, and counts records without a level as standard", () => {
    const results = [
      result({ durationMs: 30000 }),
      result({ durationMs: 26000, level: "standard" }),
      result({ durationMs: 12000, level: "easy" }),
    ];
    const kind = { mode: "classic", size: 5 } as const;
    expect(standing(results, kind).best).toBe(26000);
    expect(standing(results, { ...kind, level: "standard" }).count).toBe(2);
    expect(standing(results, { ...kind, level: "easy" })).toMatchObject({ best: 12000, count: 1 });
    expect(verdict(result({ level: "easy" }), { best: null, recent: null, count: 0 })).toMatch(
      /first Classic 5 × 5, easy/,
    );
  });

  it("reads an older stored setup, dropping options that are gone", async () => {
    localStorage.setItem(
      "dummie.focus",
      JSON.stringify({
        version: 1,
        state: {
          setup: { mode: "reverse", size: 4, showNext: true, markFound: true, level: "hard" },
          results: [],
        },
      }),
    );
    await useFocus.persist.rehydrate();
    expect(useFocus.getState().setup).toEqual({ ...DEFAULT_SETUP, mode: "reverse", size: 4 });
  });

  it("says how a table went against the best", () => {
    const now = result({ durationMs: 24000 });
    expect(verdict(now, { best: null, recent: null, count: 0 })).toMatch(/first Classic 5 × 5/);
    expect(verdict(now, { best: 25000, recent: 27000, count: 2 })).toBe(
      "New best, 1.0 s faster than before.",
    );
    expect(verdict(now, { best: 20000, recent: 22000, count: 2 })).toBe(
      "4.0 s over your best of 20.0 s. The median of your last ten is 22.0 s.",
    );
  });

  it("counts days in a row, from yesterday when today has none yet", () => {
    const at = (d: number) => new Date(2026, 11, d, 10).toISOString();
    const results = [result({ at: at(15) }), result({ at: at(16) }), result({ at: at(17) })];
    expect(streak(results, new Date(2026, 11, 17, 20))).toBe(3);
    expect(streak(results, new Date(2026, 11, 18, 8))).toBe(3);
    expect(streak(results, new Date(2026, 11, 19, 8))).toBe(0);
  });

  it("keeps the newest results in storage and exports them with a version", () => {
    const { record } = useFocus.getState();
    for (let i = 0; i < KEEP + 5; i++) record(result({ id: `r${i}` }));
    const kept = useFocus.getState().results;
    expect(kept).toHaveLength(KEEP);
    expect(kept[0].id).toBe("r5");
    const saved = JSON.parse(localStorage.getItem("dummie.focus") ?? "{}");
    expect(saved.state.results).toHaveLength(KEEP);
    const exported = JSON.parse(exportHistory(kept.slice(-1)));
    expect(exported).toMatchObject({ kind: "schulte-results", version: 1 });
    expect(exported.results[0].id).toBe(`r${KEEP + 4}`);
  });

  it("keeps a table in memory and says so when the device cannot save it", () => {
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    useFocus.getState().record(result({ id: "unsaved" }));
    expect(useFocus.getState().results.at(-1)?.id).toBe("unsaved");
    expect(useSaving.getState().failed).toBe(true);
    write.mockRestore();
    useFocus.getState().record(result({ id: "saved" }));
    expect(useSaving.getState().failed).toBe(false);
  });
});
