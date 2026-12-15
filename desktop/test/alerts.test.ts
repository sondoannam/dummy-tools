import { describe, expect, it } from "vitest";
import { alertsFor, pruneSent, traySummary } from "@/lib/alerts";
import type { UsageView } from "@/lib/planned";

const now = new Date("2026-12-15T10:00:00Z");
const inTwoHours = "2026-12-15T12:00:00.000Z";
const inThreeDays = "2026-12-18T10:00:00.000Z";

function view(profile: string, five: number | null, week: number | null = null): UsageView {
  return {
    profile,
    fiveHour: five === null ? null : { used: five, resets: inTwoHours },
    week: week === null ? null : { used: week, resets: inThreeDays },
    seen: now.toISOString(),
    tracking: true,
    history: [],
  };
}

describe("alertsFor", () => {
  it("warns once when a window passes the level and once more when it runs out", () => {
    const sent = new Set<string>();
    const first = alertsFor([view("work", 84), view("main", 30)], 80, sent, now);
    expect(first).toHaveLength(1);
    expect(first[0].title).toBe("work is at 84% of its 5-hour limit");
    expect(first[0].body).toBe("It resets in 2 h.");
    for (const key of first[0].keys) sent.add(key);

    expect(alertsFor([view("work", 88)], 80, sent, now)).toEqual([]);

    const full = alertsFor([view("work", 100)], 80, sent, now);
    expect(full.map((a) => a.title)).toEqual(["work has used its 5-hour limit"]);
    expect(full[0].body).toContain("Another profile can carry on");
    for (const key of full[0].keys) sent.add(key);
    expect(alertsFor([view("work", 100)], 80, sent, now)).toEqual([]);
  });

  it("sends only the used-up notice for a window first seen full, and watches the week too", () => {
    const due = alertsFor([view("side", 100, 95)], 80, new Set(), now);
    expect(due.map((a) => a.title)).toEqual([
      "side has used its 5-hour limit",
      "side is at 95% of its weekly limit",
    ]);
    expect(due[0].keys).toHaveLength(2);
    expect(due[1].body).toBe("It resets in 3 days.");
  });

  it("starts again after the window resets, and skips windows already past their reset", () => {
    const sent = new Set([`work:fiveHour:${inTwoHours}:warn`]);
    const next: UsageView = {
      ...view("work", 81),
      fiveHour: { used: 81, resets: "2026-12-15T17:00:00.000Z" },
    };
    expect(alertsFor([next], 80, sent, now)).toHaveLength(1);
    const later = new Date("2026-12-15T13:00:00Z");
    expect(alertsFor([view("work", 90)], 80, new Set(), later)).toEqual([]);
  });

  it("says so when Claude Code gave no reset time", () => {
    const u: UsageView = { ...view("main", null), fiveHour: { used: 91, resets: "" } };
    expect(alertsFor([u], 80, new Set(), now)[0].body).toBe(
      "Claude Code did not say when it resets.",
    );
  });
});

describe("pruneSent", () => {
  it("drops keys of windows that have reset", () => {
    const kept = pruneSent(
      [`a:fiveHour:${inTwoHours}:warn`, "a:fiveHour:2026-12-15T09:00:00.000Z:warn", "a:week::warn"],
      now,
    );
    expect(kept).toEqual([`a:fiveHour:${inTwoHours}:warn`, "a:week::warn"]);
  });
});

describe("traySummary", () => {
  it("lists every profile and puts the busiest 5-hour share next to the icon", () => {
    const summary = traySummary(
      [{ name: "main" }, { name: "work" }, { name: "side" }],
      [view("main", 31.4, 58), view("work", 92)],
      true,
    );
    expect(summary.lines).toEqual([
      "main  5h 31%  7d 58%",
      "work  5h 92%  7d –",
      "side  5h –  7d –",
    ]);
    expect(summary.tooltip.split("\n")[0]).toBe("dummie");
    expect(summary.title).toBe("92%");
    expect(traySummary([{ name: "main" }], [], true).title).toBeNull();
    expect(traySummary([{ name: "main" }], [view("main", 10)], false).title).toBeNull();
  });
});
