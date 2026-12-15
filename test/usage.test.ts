import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apply, capture, desiredSettings, setUsageTracking } from "../src/claude/ops";
import { loadProfiles, saveProfiles, storePaths } from "../src/claude/store";
import {
  bridgeStatusLine,
  currentRuntime,
  defaultLine,
  hourly,
  isBridge,
  parseRateLimits,
  profileFor,
  readUsage,
  recordUsage,
  runStatusline,
  shimPath,
  usageDir,
  writeShim,
} from "../src/claude/usage";

let root: string;
let home: string;
let mainDir: string;
let altDir: string;
const ctx = () => ({ home, log: () => {} });

/** A status line input as Claude Code sends it, with the given limits. */
const input = (five?: number, week?: number, resets = 1_900_000_000) =>
  JSON.stringify({
    session_id: "abc",
    model: { display_name: "Opus" },
    ...(five === undefined && week === undefined
      ? {}
      : {
          rate_limits: {
            ...(five === undefined
              ? {}
              : { five_hour: { used_percentage: five, resets_at: resets } }),
            ...(week === undefined
              ? {}
              : { seven_day: { used_percentage: week, resets_at: resets } }),
          },
        }),
  });

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dummie-usage-")));
  home = path.join(root, ".dummie", "claude");
  mainDir = path.join(root, ".claude");
  altDir = path.join(root, ".claude-alt");
  fs.mkdirSync(mainDir, { recursive: true });
  fs.mkdirSync(altDir, { recursive: true });
  saveProfiles(
    {
      version: 2,
      profiles: { main: { dir: mainDir, default: true }, alt: { dir: altDir } },
    },
    home,
  );
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("reading the status line input", () => {
  it("takes the 5-hour and weekly windows and turns reset times into dates", () => {
    expect(parseRateLimits(JSON.parse(input(23.5, 41.2)))).toEqual({
      fiveHour: { used: 23.5, resets: new Date(1_900_000_000_000).toISOString() },
      week: { used: 41.2, resets: new Date(1_900_000_000_000).toISOString() },
    });
    expect(parseRateLimits(JSON.parse(input(10)))).toMatchObject({ week: null });
  });

  it("has nothing for accounts without limits or for broken input", () => {
    expect(parseRateLimits(JSON.parse(input()))).toBeUndefined();
    expect(
      parseRateLimits({ rate_limits: { spend_limit: { used_percentage: 5 } } }),
    ).toBeUndefined();
    expect(
      parseRateLimits({ rate_limits: { five_hour: { used_percentage: "x" } } }),
    ).toBeUndefined();
    expect(parseRateLimits("nope")).toBeUndefined();
  });

  it("finds the profile from CLAUDE_CONFIG_DIR, or the default one without it", () => {
    const data = loadProfiles(home);
    expect(profileFor(data, undefined)?.[0]).toBe("main");
    expect(profileFor(data, `${altDir}${path.sep}`)?.[0]).toBe("alt");
    expect(profileFor(data, path.join(root, "elsewhere"))).toBeUndefined();
  });
});

describe("recording usage", () => {
  it("keeps the latest numbers and a sample at most every ten minutes unless they move", () => {
    const t = (min: number) => new Date(Date.UTC(2026, 11, 15, 8, min));
    recordUsage(home, "alt", JSON.parse(input(10, 40)), t(0));
    recordUsage(home, "alt", JSON.parse(input(10.2, 40)), t(2)); // same when rounded
    recordUsage(home, "alt", JSON.parse(input(12, 40)), t(4)); // moved
    recordUsage(home, "alt", JSON.parse(input(12, 40)), t(15)); // ten minutes passed
    expect(recordUsage(home, "alt", JSON.parse(input()), t(20))).toBeUndefined();

    const log = fs
      .readFileSync(path.join(usageDir(home), "alt.log"), "utf8")
      .trim()
      .split("\n");
    expect(log.map((l) => JSON.parse(l).fiveHour)).toEqual([10, 12, 12]);
    const latest = JSON.parse(fs.readFileSync(path.join(usageDir(home), "alt.json"), "utf8"));
    expect(latest).toMatchObject({ fiveHour: { used: 12 }, seen: t(15).toISOString() });
  });

  it("shows one sample per hour of the last three days and hides windows that reset", () => {
    const now = new Date(Date.UTC(2026, 11, 15, 12));
    const at = (h: number, m = 0) =>
      new Date(now.getTime() - h * 3_600_000 + m * 60_000).toISOString();
    const samples = [
      { at: at(100), fiveHour: 1, week: 1 },
      { at: at(5), fiveHour: 2, week: 2 },
      { at: at(5, 30), fiveHour: 3, week: 2 },
      { at: at(1), fiveHour: 4, week: 3 },
    ];
    expect(hourly(samples, now).map((s) => s.fiveHour)).toEqual([3, 4]);

    recordUsage(home, "main", JSON.parse(input(50, 20, now.getTime() / 1000 - 60)), now);
    const views = readUsage(home, loadProfiles(home), now);
    expect(views.find((v) => v.profile === "main")).toMatchObject({
      fiveHour: null,
      week: null,
      seen: now.toISOString(),
      tracking: false,
    });
    expect(views.find((v) => v.profile === "alt")).toMatchObject({ seen: null, history: [] });
  });
});

describe("the status line", () => {
  it("prints a short default with the profile's numbers", () => {
    const out = runStatusline(input(42.4, 13), { CLAUDE_CONFIG_DIR: altDir }, home);
    expect(out).toBe("alt  5h 42%  7d 13%\n");
    expect(defaultLine("main", undefined)).toBe("main");
    // Input with no limits shows the last known numbers
    expect(runStatusline(input(), { CLAUDE_CONFIG_DIR: altDir }, home)).toBe(
      "alt  5h 42%  7d 13%\n",
    );
    expect(runStatusline("not json", {}, home)).toBe("main\n");
  });

  it("runs the profile's own status line with the same input after recording", () => {
    const script = path.join(root, "mine.js");
    fs.writeFileSync(
      script,
      "let s='';process.stdin.on('data',c=>s+=c).on('end',()=>process.stdout.write('mine:'+JSON.parse(s).model.display_name))",
    );
    const profiles = loadProfiles(home);
    profiles.profiles.alt.usage = {
      original: { type: "command", command: `"${process.execPath}" "${script}"` },
    };
    saveProfiles(profiles, home);
    const out = runStatusline(input(5, 6), { ...process.env, CLAUDE_CONFIG_DIR: altDir }, home);
    expect(out).toBe("mine:Opus");
    expect(fs.existsSync(path.join(usageDir(home), "alt.json"))).toBe(true);
  });

  it("starts a standalone binary by itself and the npm CLI through node", () => {
    expect(currentRuntime(true, ["/app/dummie", "/$bunfs/root/dummie"], "/app/dummie")).toEqual({
      exec: "/app/dummie",
    });
    expect(currentRuntime(false, ["/usr/bin/node", "cli.js"], "/usr/bin/node")).toEqual({
      exec: "/usr/bin/node",
      script: path.resolve("cli.js"),
    });
  });

  it("writes a shim that runs this dummie, and only when it changed", () => {
    const file = writeShim(home, { exec: "/opt/node", script: "/opt/it's/cli.js" });
    expect(file).toBe(shimPath(home));
    const text = fs.readFileSync(file, "utf8");
    if (process.platform === "win32") expect(text).toContain('"/opt/node" "/opt/it\'s/cli.js" %*');
    else expect(text).toBe(`#!/bin/sh\nexec '/opt/node' '/opt/it'\\''s/cli.js' "$@"\n`);
    const mtime = fs.statSync(file).mtimeMs;
    writeShim(home, { exec: "/opt/node", script: "/opt/it's/cli.js" });
    expect(fs.statSync(file).mtimeMs).toBe(mtime);
    expect(isBridge(bridgeStatusLine(home))).toBe(true);
    expect(bridgeStatusLine(home, { command: "x", padding: 2, other: 1 })).toMatchObject({
      padding: 2,
    });
  });
});

describe("turning tracking on and off", () => {
  const settingsOf = (dir: string) =>
    JSON.parse(fs.readFileSync(path.join(dir, "settings.json"), "utf8"));

  it("wraps the profile's status line and puts it back", () => {
    const mine = { type: "command", command: "echo mine", padding: 1 };
    fs.writeFileSync(
      path.join(altDir, "settings.json"),
      JSON.stringify({ statusLine: mine, x: 1 }),
    );
    const on = setUsageTracking(ctx(), "alt", true);
    expect(on.shim && fs.existsSync(on.shim)).toBe(true);
    expect(settingsOf(altDir).statusLine).toMatchObject({ padding: 1 });
    expect(isBridge(settingsOf(altDir).statusLine)).toBe(true);
    expect(loadProfiles(home).profiles.alt.usage).toEqual({ original: mine });
    // Turning it on twice keeps the first original
    setUsageTracking(ctx(), "alt", true);
    expect(loadProfiles(home).profiles.alt.usage).toEqual({ original: mine });

    setUsageTracking(ctx(), "alt", false);
    expect(settingsOf(altDir)).toEqual({ statusLine: mine, x: 1 });
    expect(loadProfiles(home).profiles.alt.usage).toBeUndefined();
  });

  it("removes the setting again for a profile that had no status line", () => {
    setUsageTracking(ctx(), "main", true);
    expect(isBridge(settingsOf(mainDir).statusLine)).toBe(true);
    setUsageTracking(ctx(), "main", false);
    expect(settingsOf(mainDir)).toEqual({});
  });

  it("keeps the bridge out of the store and puts it back on apply", () => {
    const mine = { type: "command", command: "echo shared" };
    fs.writeFileSync(path.join(mainDir, "settings.json"), JSON.stringify({ statusLine: mine }));
    setUsageTracking(ctx(), "main", true);
    capture(ctx(), "main");
    const base = JSON.parse(fs.readFileSync(storePaths(home).settingsBase, "utf8"));
    expect(base.statusLine).toEqual(mine);

    setUsageTracking(ctx(), "alt", true);
    const profiles = loadProfiles(home);
    const want = desiredSettings(ctx(), "alt", profiles.profiles.alt);
    expect(isBridge(want?.desired.statusLine)).toBe(true);
    apply(ctx(), ["alt"], { plugins: false });
    expect(isBridge(settingsOf(altDir).statusLine)).toBe(true);
    // The bridge for alt runs the shared status line and passes its output through
    // as is (cmd's echo ends lines with \r\n on Windows).
    expect(runStatusline(input(1, 2), { ...process.env, CLAUDE_CONFIG_DIR: altDir }, home)).toMatch(
      /^shared\r?\n$/,
    );
  });
});
