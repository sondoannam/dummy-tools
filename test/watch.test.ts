import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { storePaths } from "../src/claude/store";
import { type ChangeArea, type Watcher, watchClaude } from "../src/claude/watch";

let root: string;
let watcher: Watcher | undefined;

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dummie-watch-")));
});

afterEach(() => {
  watcher?.close();
  watcher = undefined;
  fs.rmSync(root, { recursive: true, force: true });
});

/** How long to wait for a change; macOS runners can take seconds to report one. */
const WAIT_MS = 10_000;

/** Wait until `areas` holds `area`, or fail with what was seen. */
async function waitFor(areas: ChangeArea[], area: ChangeArea): Promise<void> {
  const until = Date.now() + WAIT_MS;
  while (!areas.includes(area)) {
    if (Date.now() > until) throw new Error(`no "${area}" change, saw ${areas.join(", ")}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

// A test waits for up to three changes, each up to WAIT_MS, so give it room past that.
describe("watchClaude", { timeout: WAIT_MS * 4 }, () => {
  it("tells which area changed, once per burst, and writes nothing", async () => {
    const home = path.join(root, "store");
    const profile = path.join(root, ".claude-alt");
    fs.mkdirSync(path.join(profile, "projects", "-work"), { recursive: true });
    const store = storePaths(home);
    fs.mkdirSync(path.dirname(store.profiles), { recursive: true });
    fs.writeFileSync(
      store.profiles,
      JSON.stringify({ version: 2, profiles: { alt: { dir: profile } } }),
    );
    const before = fs.readFileSync(store.profiles, "utf8");

    const areas: ChangeArea[] = [];
    watcher = watchClaude(home, (a) => areas.push(a));
    expect(watcher.watching()).toEqual(
      expect.arrayContaining([store.home, profile, path.join(profile, "projects")]),
    );

    const file = path.join(profile, "projects", "-work", "a.jsonl");
    for (let i = 0; i < 5; i++) fs.appendFileSync(file, `line ${i}\n`);
    await waitFor(areas, "sessions");
    await new Promise((r) => setTimeout(r, 500));
    expect(areas.filter((a) => a === "sessions")).toHaveLength(1);

    fs.writeFileSync(path.join(profile, "settings.json"), "{}");
    await waitFor(areas, "profiles");

    // Usage lives in the store but is its own area, so it reloads only the usage lists
    const usage = path.join(store.home, "usage");
    fs.mkdirSync(usage, { recursive: true });
    areas.length = 0;
    await new Promise((r) => setTimeout(r, 400));
    areas.length = 0;
    fs.writeFileSync(path.join(usage, "alt.json"), "{}");
    await waitFor(areas, "usage");
    expect(areas).not.toContain("store");

    expect(fs.readFileSync(store.profiles, "utf8")).toBe(before);
  });

  it("picks up a folder that appears later and stops after close", async () => {
    const home = path.join(root, "store");
    const profile = path.join(root, ".claude-new");
    fs.mkdirSync(profile, { recursive: true });
    const store = storePaths(home);
    fs.mkdirSync(path.dirname(store.profiles), { recursive: true });
    fs.writeFileSync(
      store.profiles,
      JSON.stringify({ version: 2, profiles: { neu: { dir: profile } } }),
    );
    const areas: ChangeArea[] = [];
    watcher = watchClaude(home, (a) => areas.push(a));
    expect(watcher.watching()).not.toContain(path.join(profile, "projects"));

    fs.mkdirSync(path.join(profile, "projects"));
    await waitFor(areas, "profiles");
    expect(watcher.watching()).toContain(path.join(profile, "projects"));

    watcher.close();
    expect(watcher.watching()).toEqual([]);
    const seen = areas.length;
    fs.writeFileSync(path.join(profile, "projects", "late.jsonl"), "x\n");
    await new Promise((r) => setTimeout(r, 500));
    expect(areas).toHaveLength(seen);
  });
});
