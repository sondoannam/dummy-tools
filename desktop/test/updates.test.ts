import { describe, expect, it } from "vitest";
import type { UpdateView } from "@/lib/shell";
import { updateStatus } from "@/shell/updates";

const newest: UpdateView = { current: "0.1.0", enabled: true, available: null };

describe("updateStatus", () => {
  it("shows a failed check over an older result", () => {
    expect(updateStatus(newest, new Error("offline"), false)).toBe(
      "Could not check for updates: Error: offline",
    );
  });

  it("names the ready version, the newest one and builds that do not update", () => {
    const ready = { ...newest, available: { version: "0.2.0", notes: null, date: null } };
    expect(updateStatus(ready, null, false)).toBe("dummie 0.2.0 is ready. You have 0.1.0.");
    expect(updateStatus(newest, null, false)).toBe("You have the newest version, 0.1.0.");
    expect(updateStatus({ ...newest, enabled: false }, new Error("x"), false)).toMatch(
      /^This build \(0\.1\.0\) does not update itself/,
    );
    expect(updateStatus(undefined, null, true)).toBe("Checking…");
    expect(updateStatus(undefined, null, false)).toBe("Not checked yet.");
  });
});
