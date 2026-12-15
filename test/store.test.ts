import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lockPath, lockTiming, readLock, unlock, withLock } from "../src/claude/lock";
import { addProfile, apply, type Context, capture, listBackups } from "../src/claude/ops";
import { legacyLeftovers, loadProfiles, STORE_SCHEMA, storePaths } from "../src/claude/store";

const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
const writeJson = (file: string, value: unknown) => write(file, JSON.stringify(value));
const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));

let home: string;
let root: string;
let ctx: Context;
const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
const timing = { ...lockTiming };

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-store-"));
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  root = path.join(home, ".dummie", "claude");
  ctx = { home: root, log: () => {} };
  write(path.join(home, ".claude", "CLAUDE.md"), "# rules");
  lockTiming.waitMs = 200;
  lockTiming.pollMs = 20;
});

afterEach(() => {
  process.env.HOME = saved.HOME;
  process.env.USERPROFILE = saved.USERPROFILE;
  Object.assign(lockTiming, timing);
  fs.rmSync(home, { recursive: true, force: true });
});

/** A lock file as another process would leave it. */
function foreignLock(pid: number, started = new Date().toISOString()) {
  fs.mkdirSync(root, { recursive: true });
  writeJson(lockPath(root), {
    pid,
    host: os.hostname(),
    started,
    command: "apply",
    token: "someone-else",
  });
}

/** A pid that no process has right now. */
function deadPid(): number {
  for (let pid = 4_000_000; ; pid++) {
    try {
      process.kill(pid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") return pid;
    }
  }
}

describe("store lock", () => {
  it("is taken for a write and released after it, also when nested", () => {
    withLock(root, "outer", () => {
      expect(readLock(root)?.command).toBe("outer");
      withLock(root, "inner", () => {
        expect(readLock(root)?.command).toBe("outer");
      });
      expect(fs.existsSync(lockPath(root))).toBe(true);
    });
    expect(fs.existsSync(lockPath(root))).toBe(false);
  });

  it("refuses to write while another running process holds it", () => {
    foreignLock(process.ppid);
    expect(() => capture(ctx)).toThrow(/in use by "apply".*Try again/);
    expect(readLock(root)?.token).toBe("someone-else");
    expect(() => unlock(root)).toThrow(/still running/);
    expect(unlock(root, true).removed?.pid).toBe(process.ppid);
    expect(() => capture(ctx)).not.toThrow();
  });

  it("reports a lock whose process is gone instead of breaking it", () => {
    foreignLock(deadPid());
    expect(() => capture(ctx)).toThrow(/dummie claude unlock/);
    expect(fs.existsSync(lockPath(root))).toBe(true);
    expect(unlock(root).removed?.command).toBe("apply");
    expect(unlock(root)).toEqual({});
  });

  it("leaves a lock alone that another process took meanwhile", () => {
    withLock(root, "mine", () => {
      fs.rmSync(lockPath(root));
      foreignLock(process.ppid);
    });
    expect(readLock(root)?.token).toBe("someone-else");
  });

  it("does not lock for reads and dry runs", () => {
    capture(ctx);
    foreignLock(process.ppid);
    expect(loadProfiles(root).profiles.main).toBeDefined();
    expect(() => apply(ctx, ["main"], { dryRun: true, plugins: false })).not.toThrow();
    expect(() => apply(ctx, ["main"], { plugins: false })).toThrow(/in use/);
  });
});

describe("schema 2 store", () => {
  /** The layout dummie 2.x writes. */
  function legacyStore() {
    write(path.join(root, "shared", "agents", "a.md"), "# a");
    writeJson(path.join(root, "settings.base.json"), { model: "opus" });
    writeJson(path.join(root, "mcp.json"), { mcpServers: {} });
    writeJson(path.join(root, "plugins.json"), { marketplaces: {}, plugins: [] });
    writeJson(path.join(root, "profiles", "alt", "settings.override.json"), { model: "haiku" });
    write(path.join(root, "backups", "2026-01-01T00-00-00-000Z-main", "agents", "x.md"), "x");
    writeJson(path.join(root, "profiles.json"), {
      version: 1,
      profiles: {
        main: { dir: path.join(home, ".claude"), default: true },
        alt: { dir: path.join(home, ".claude-alt") },
      },
    });
  }

  it("keeps a new store in v2/ and leaves 2.x an empty profiles.json", () => {
    capture(ctx);
    const paths = storePaths(root);
    expect(fs.existsSync(path.join(paths.home, "shared", "CLAUDE.md"))).toBe(true);
    expect(readJson(paths.legacyProfiles)).toEqual({ version: 1, profiles: {} });
    addProfile(ctx, "alt");
    expect(readJson(paths.profiles).version).toBe(STORE_SCHEMA);
    expect(fs.readdirSync(root).sort()).toEqual(["profiles.json", "v2"]);
  });

  it("moves a 2.x store into v2/ with a snapshot, keeping profiles and backups", () => {
    legacyStore();
    const data = loadProfiles(root);
    expect(Object.keys(data.profiles)).toEqual(["main", "alt"]);
    const v2 = storePaths(root).home;
    expect(fs.readFileSync(path.join(v2, "shared", "agents", "a.md"), "utf8")).toBe("# a");
    expect(readJson(path.join(v2, "profiles", "alt", "settings.override.json")).model).toBe(
      "haiku",
    );
    expect(readJson(path.join(v2, "profiles.json")).version).toBe(STORE_SCHEMA);
    expect(fs.readdirSync(root).sort()).toEqual(["profiles.json", "v2"]);
    expect(readJson(path.join(root, "profiles.json"))).toEqual({ version: 1, profiles: {} });
    const kinds = listBackups(ctx).map((b) => [b.kind, b.label]);
    expect(kinds).toContainEqual(["store", "migrate"]);
    expect(kinds).toContainEqual(["unknown", undefined]);
    expect(legacyLeftovers(root)).toEqual([]);
  });

  it("points profile links at the moved store and leaves other links alone", () => {
    legacyStore();
    const alt = path.join(home, ".claude-alt");
    fs.mkdirSync(path.join(alt, "skills"), { recursive: true });
    const kind = process.platform === "win32" ? "junction" : "dir";
    fs.symlinkSync(path.join(root, "shared", "agents"), path.join(alt, "agents"), kind);
    const own = path.join(home, "my-skill");
    fs.mkdirSync(own);
    fs.symlinkSync(own, path.join(alt, "skills", "mine"), kind);
    loadProfiles(root);
    const v2 = storePaths(root).home;
    expect(fs.realpathSync(path.join(alt, "agents"))).toBe(
      fs.realpathSync(path.join(v2, "shared", "agents")),
    );
    expect(fs.realpathSync(path.join(alt, "skills", "mine"))).toBe(fs.realpathSync(own));
  });

  it("finishes a move that was cut off halfway", () => {
    legacyStore();
    const partial = path.join(root, "v2.partial");
    fs.mkdirSync(partial);
    fs.renameSync(path.join(root, "shared"), path.join(partial, "shared"));
    expect(Object.keys(loadProfiles(root).profiles)).toEqual(["main", "alt"]);
    const v2 = storePaths(root).home;
    expect(fs.existsSync(path.join(v2, "shared", "agents", "a.md"))).toBe(true);
    expect(fs.existsSync(path.join(v2, "settings.base.json"))).toBe(true);
    expect(fs.existsSync(partial)).toBe(false);
  });

  it("ignores what 2.x writes after the move, and says so", () => {
    capture(ctx);
    // A 2.x CLI captures and adds a profile in the old layout
    write(path.join(root, "shared", "agents", "old.md"), "# old");
    writeJson(path.join(root, "profiles.json"), {
      version: 1,
      profiles: { other: { dir: path.join(home, ".claude-other") } },
    });
    expect(legacyLeftovers(root)).toEqual(["shared", "profiles.json"]);
    expect(Object.keys(loadProfiles(root).profiles)).toEqual(["main"]);
    apply(ctx, ["main"], { plugins: false });
    expect(fs.existsSync(path.join(home, ".claude", "agents", "old.md"))).toBe(false);
  });

  it("becomes read-only when a newer schema wrote the store", () => {
    capture(ctx);
    const file = storePaths(root).profiles;
    writeJson(file, { version: STORE_SCHEMA + 1, profiles: {} });
    expect(() => capture(ctx)).toThrow(/newer dummie.*read-only/);
    expect(() => addProfile(ctx, "alt")).toThrow(/read-only/);
    expect(readJson(file).version).toBe(STORE_SCHEMA + 1);
  });
});
