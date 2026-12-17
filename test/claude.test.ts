import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClaudeCli, MarketplaceInfo, PluginInfo } from "../src/claude/cli";
import { isPortablePlugin, marketplaceSource } from "../src/claude/cli";
import { sameFileContent } from "../src/claude/fsutil";
import {
  addProfile,
  apply,
  backupStore,
  type Context,
  capture,
  envCommand,
  listBackups,
  restoreBackup,
  status,
} from "../src/claude/ops";
import { setupMatrix } from "../src/claude/setup";
import {
  getProfile,
  loadProfiles,
  overridePath,
  profileEnv,
  settingsForBase,
} from "../src/claude/store";

const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
const writeJson = (file: string, value: unknown) => write(file, JSON.stringify(value, null, 2));
const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const isLink = (p: string) => fs.lstatSync(p).isSymbolicLink();

/** A fake `claude` CLI that keeps marketplaces and plugins per config dir. */
function fakeCli(initial: Record<string, { markets: MarketplaceInfo[]; plugins: PluginInfo[] }>) {
  const state = initial;
  const calls: string[] = [];
  const key = (env: NodeJS.ProcessEnv) => env.CLAUDE_CONFIG_DIR ?? "default";
  const get = (env: NodeJS.ProcessEnv) => {
    state[key(env)] ??= { markets: [], plugins: [] };
    return state[key(env)];
  };
  const cli: ClaudeCli = {
    listMarketplaces: (env) => {
      calls.push(`list-markets ${key(env)}`);
      return get(env).markets;
    },
    listPlugins: (env) => {
      calls.push(`list-plugins ${key(env)}`);
      return get(env).plugins;
    },
    addMarketplace: (source, env) => {
      calls.push(`add ${source} ${key(env)}`);
      get(env).markets.push({ name: path.basename(source), source: "directory", path: source });
    },
    installPlugin: (id, env) => {
      calls.push(`install ${id} ${key(env)}`);
      get(env).plugins.push({ id, scope: "user", enabled: true });
    },
  };
  return { cli, calls, state };
}

let home: string;
let ctx: Context;
let fake: ReturnType<typeof fakeCli>;
const savedEnv = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };

beforeEach(() => {
  // Point the home directory at a temp folder so ~/.claude and ~/.claude.json are fakes
  home = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-claude-"));
  process.env.HOME = home;
  process.env.USERPROFILE = home;
  const main = path.join(home, ".claude");
  write(path.join(main, "skills", "review", "SKILL.md"), "# review");
  write(path.join(main, "skills", "notes.md"), "loose file");
  write(path.join(main, "skills", "synced", "account-skill", "SKILL.md"), "# account");
  write(path.join(main, "agents", "planner.md"), "# planner");
  write(path.join(main, "CLAUDE.md"), "# my rules");
  write(path.join(main, ".credentials.json"), '{"token":"SECRET-TOKEN"}');
  write(path.join(main, "history.jsonl"), "{}");
  writeJson(path.join(main, "settings.json"), {
    model: "opus",
    permissions: { allow: ["Bash(ls)"] },
    env: { FOO: "1", CLAUDE_CONFIG_DIR: "/somewhere" },
    enabledPlugins: { "tool@mkt": true, "acct@synced": true },
    extraKnownMarketplaces: { mkt: { source: { source: "github", repo: "o/mkt" } } },
  });
  writeJson(path.join(home, ".claude.json"), {
    numStartups: 4,
    oauthAccount: { emailAddress: "someone@example.com" },
    userID: "user-id",
    mcpServers: { docs: { type: "http", url: "https://example.com/mcp" } },
  });
  fake = fakeCli({
    default: {
      markets: [
        { name: "mkt", source: "github", repo: "o/mkt" },
        { name: "team", source: "claudeai" },
      ],
      plugins: [
        { id: "tool@mkt", scope: "user", enabled: true },
        { id: "off@mkt", scope: "user", enabled: false },
        { id: "proj@mkt", scope: "project", enabled: true },
        { id: "acct@synced", scope: "synced", enabled: true },
        { id: "shared@team", scope: "user", enabled: true },
      ],
    },
  });
  ctx = { home: path.join(home, ".dummie", "claude"), cli: fake.cli, log: () => {} };
});

afterEach(() => {
  process.env.HOME = savedEnv.HOME;
  process.env.USERPROFILE = savedEnv.USERPROFILE;
  fs.rmSync(home, { recursive: true, force: true });
});

const storeFile = (...p: string[]) => path.join(ctx.home, "v2", ...p);

describe("capture", () => {
  it("copies only the shareable setup and never the login", () => {
    const res = capture(ctx);
    expect(res.warnings).toEqual([]);
    expect(fs.readFileSync(storeFile("shared", "skills", "review", "SKILL.md"), "utf8")).toBe(
      "# review",
    );
    expect(fs.existsSync(storeFile("shared", "skills", "notes.md"))).toBe(true);
    expect(fs.existsSync(storeFile("shared", "skills", "synced"))).toBe(false);
    expect(fs.existsSync(storeFile("shared", "agents", "planner.md"))).toBe(true);
    expect(fs.existsSync(storeFile("shared", "CLAUDE.md"))).toBe(true);

    // Nothing in the store holds the token or account details
    const all = fs
      .readdirSync(ctx.home, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => fs.readFileSync(path.join(d.parentPath, d.name), "utf8"))
      .join("\n");
    expect(all).not.toContain("SECRET-TOKEN");
    expect(all).not.toContain("someone@example.com");
    expect(all).not.toContain("user-id");
    expect(fs.existsSync(storeFile("shared", "history.jsonl"))).toBe(false);
  });

  it("strips plugin keys and CLAUDE_CONFIG_DIR from the settings base", () => {
    capture(ctx);
    expect(readJson(storeFile("settings.base.json"))).toEqual({
      model: "opus",
      permissions: { allow: ["Bash(ls)"] },
      env: { FOO: "1" },
    });
  });

  it("keeps only the mcpServers key of .claude.json", () => {
    capture(ctx);
    expect(readJson(storeFile("mcp.json"))).toEqual({
      mcpServers: { docs: { type: "http", url: "https://example.com/mcp" } },
    });
    if (process.platform !== "win32") {
      expect(fs.statSync(storeFile("mcp.json")).mode & 0o777).toBe(0o600);
    }
  });

  it("records portable plugins only", () => {
    capture(ctx);
    expect(readJson(storeFile("plugins.json"))).toEqual({
      marketplaces: { mkt: "o/mkt" },
      plugins: ["tool@mkt"],
      skipped: [
        { id: "acct@synced", reason: "its files are not on this computer yet" },
        { id: "off@mkt", reason: "turned off in this profile" },
        { id: "proj@mkt", reason: "installed for one project only (project scope)" },
        {
          id: "shared@team",
          reason: "its marketplace team has no source to add elsewhere",
        },
      ],
    });
  });

  it("warns and still captures the rest without the claude CLI", () => {
    const res = capture({ ...ctx, cli: undefined });
    expect(res.warnings[0]).toMatch(/claude CLI was not found/);
    expect(fs.existsSync(storeFile("plugins.json"))).toBe(false);
    expect(fs.existsSync(storeFile("settings.base.json"))).toBe(true);
  });
});

describe("apply", () => {
  it("sets up a new profile and is idempotent", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    expect(alt.dir).toBe(path.join(home, ".claude-alt"));
    writeJson(overridePath("alt", ctx.home), { model: "sonnet" });

    // A new profile has no directory yet, so the CLI is not asked about it
    const dry = apply(ctx, ["alt"], { dryRun: true });
    expect(fs.existsSync(alt.dir)).toBe(false);
    expect(fake.calls.some((c) => c.endsWith(alt.dir))).toBe(false);
    expect(dry.applied.map((a) => a.summary)).toContain("install plugin tool@mkt");

    const res = apply(ctx, ["alt"]);
    expect(res.warnings).toEqual([]);
    expect(isLink(path.join(alt.dir, "agents"))).toBe(true);
    expect(isLink(path.join(alt.dir, "skills", "review"))).toBe(true);
    expect(isLink(path.join(alt.dir, "skills"))).toBe(false);
    expect(fs.readFileSync(path.join(alt.dir, "skills", "notes.md"), "utf8")).toBe("loose file");
    expect(fs.readFileSync(path.join(alt.dir, "CLAUDE.md"), "utf8")).toBe("# my rules");
    expect(readJson(path.join(alt.dir, "settings.json"))).toEqual({
      model: "sonnet",
      permissions: { allow: ["Bash(ls)"] },
      env: { FOO: "1" },
    });
    expect(readJson(path.join(alt.dir, ".claude.json")).mcpServers.docs.url).toBe(
      "https://example.com/mcp",
    );
    expect(fake.calls).toContain(`add o/mkt ${alt.dir}`);
    expect(fake.calls).toContain(`install tool@mkt ${alt.dir}`);
    expect(fs.existsSync(path.join(alt.dir, ".credentials.json"))).toBe(false);

    // Edits through a link show up in the store, so every profile sees them
    write(path.join(alt.dir, "agents", "new.md"), "x");
    expect(fs.existsSync(storeFile("shared", "agents", "new.md"))).toBe(true);

    const again = apply(ctx, ["alt"]);
    expect(again.applied).toEqual([]);
  });

  it("replaces the default profile's folders with links and keeps the account's own", () => {
    capture(ctx);
    const res = apply(ctx, ["main"], { plugins: false });
    const main = path.join(home, ".claude");
    expect(isLink(path.join(main, "agents"))).toBe(true);
    expect(isLink(path.join(main, "skills", "review"))).toBe(true);
    expect(fs.existsSync(path.join(main, "skills", "synced", "account-skill", "SKILL.md"))).toBe(
      true,
    );
    // The folders it replaced are in the backup
    expect(res.backups).toHaveLength(1);
    expect(fs.existsSync(path.join(res.backups[0], "agents", "planner.md"))).toBe(true);
    // Untouched: login, account keys and the profile's plugin choices
    expect(fs.readFileSync(path.join(main, ".credentials.json"), "utf8")).toContain("SECRET");
    const settings = readJson(path.join(main, "settings.json"));
    expect(settings.enabledPlugins).toEqual({ "tool@mkt": true, "acct@synced": true });
    expect(settings.env.CLAUDE_CONFIG_DIR).toBe("/somewhere");
    expect(readJson(path.join(home, ".claude.json")).oauthAccount).toBeDefined();
  });

  it("replaces only mcpServers in .claude.json and backs the file up", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    writeJson(path.join(alt.dir, ".claude.json"), {
      oauthAccount: { emailAddress: "other@example.com" },
      projects: { "/x": { allowedTools: [] } },
      mcpServers: { old: { command: "old" } },
    });
    const res = apply(ctx, ["alt"], { plugins: false });
    const after = readJson(path.join(alt.dir, ".claude.json"));
    expect(after.oauthAccount.emailAddress).toBe("other@example.com");
    expect(after.projects).toEqual({ "/x": { allowedTools: [] } });
    expect(Object.keys(after.mcpServers)).toEqual(["docs"]);
    // The snapshot holds only the replaced key, never the account data around it
    expect(fs.existsSync(path.join(res.backups[0], ".claude.json"))).toBe(false);
    const snap = readJson(path.join(res.backups[0], "mcp-servers.json"));
    expect(snap.hadMcpServers).toBe(true);
    expect(snap.mcpServers.old).toBeDefined();
    expect(JSON.stringify(snap)).not.toMatch(/other@example\.com|allowedTools/);
  });

  it("changes nothing on a dry run", () => {
    capture(ctx);
    const res = apply(ctx, ["main"], { dryRun: true, plugins: false });
    expect(res.applied.length).toBeGreaterThan(0);
    expect(isLink(path.join(home, ".claude", "agents"))).toBe(false);
    // No snapshot either: the first capture had nothing to snapshot, and dry runs save none
    expect(fs.existsSync(storeFile("backups"))).toBe(false);
  });

  it("refuses to run before capture", () => {
    expect(() => apply(ctx, ["main"])).toThrow(/capture/);
  });
});

describe("status", () => {
  it("reports logins by presence and pending changes", () => {
    capture(ctx);
    addProfile(ctx, "alt");
    const list = status(ctx);
    const main = list.find((s) => s.name === "main");
    const alt = list.find((s) => s.name === "alt");
    expect(main?.loggedIn).toBe(true);
    expect(main?.pending.length).toBeGreaterThan(0);
    expect(alt?.exists).toBe(false);
    expect(alt?.loggedIn).toBe(false);
    apply(ctx, ["main", "alt"], { plugins: false });
    expect(status(ctx).every((s) => s.pending.length === 0)).toBe(true);
  });
});

describe("profiles and helpers", () => {
  it("defaults to main at ~/.claude and runs it without CLAUDE_CONFIG_DIR", () => {
    const main = loadProfiles(ctx.home).profiles.main;
    expect(main).toEqual({ dir: path.join(home, ".claude"), default: true });
    expect(profileEnv(main, { CLAUDE_CONFIG_DIR: "/x", A: "1" })).toEqual({ A: "1" });
    expect(profileEnv({ dir: "/p" }, {}).CLAUDE_CONFIG_DIR).toBe("/p");
  });

  it("rejects bad names, duplicates and shared directories", () => {
    expect(() => addProfile(ctx, "bad name")).toThrow(/Invalid profile name/);
    addProfile(ctx, "alt");
    expect(() => addProfile(ctx, "alt")).toThrow(/already exists/);
    expect(() => addProfile(ctx, "copy", path.join(home, ".claude"))).toThrow(/belongs to/);
  });

  it("prints shell commands", () => {
    const p = { dir: "/home/u/.claude-alt" };
    expect(envCommand(p, "bash")).toBe("export CLAUDE_CONFIG_DIR='/home/u/.claude-alt'");
    expect(envCommand(p, "pwsh")).toBe("$env:CLAUDE_CONFIG_DIR = '/home/u/.claude-alt'");
    expect(envCommand(p, "fish")).toBe("set -gx CLAUDE_CONFIG_DIR '/home/u/.claude-alt'");
    expect(envCommand(p, "cmd")).toBe('set "CLAUDE_CONFIG_DIR=/home/u/.claude-alt"');
    expect(envCommand({ dir: "/x", default: true }, "bash")).toBe("unset CLAUDE_CONFIG_DIR");
  });

  it("backs up the store without its snapshots, and never inside it", () => {
    capture(ctx);
    capture(ctx); // the second capture snapshots the first
    expect(fs.readdirSync(storeFile("backups")).length).toBe(1);
    const out = backupStore(ctx, path.join(home, "bk"));
    expect(fs.existsSync(path.join(out, "shared", "CLAUDE.md"))).toBe(true);
    expect(fs.existsSync(path.join(out, "backups"))).toBe(false);
    expect(() => backupStore(ctx, storeFile("inside"))).toThrow(/outside the store/);
  });

  it("maps marketplace sources and filters plugins", () => {
    expect(marketplaceSource({ name: "a", source: "github", repo: "o/r", ref: "v1" })).toBe(
      "o/r#v1",
    );
    expect(marketplaceSource({ name: "a", source: "git", url: "git@h:o/r.git" })).toBe(
      "git@h:o/r.git",
    );
    expect(marketplaceSource({ name: "a", source: "directory", path: "/m" })).toBe("/m");
    expect(marketplaceSource({ name: "a", source: "claudeai" })).toBeUndefined();
    expect(isPortablePlugin({ id: "x@skills-dir", scope: "user", enabled: true })).toBe(false);
    expect(settingsForBase({ env: { CLAUDE_CONFIG_DIR: "/x" } })).toEqual({});
  });
});

describe("edge cases", () => {
  it("keeps skills/synced when a linked skills folder becomes a real one", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    const elsewhere = path.join(home, "dotfiles-skills");
    write(path.join(elsewhere, "synced", "acct", "SKILL.md"), "# acct");
    fs.mkdirSync(alt.dir, { recursive: true });
    fs.symlinkSync(elsewhere, path.join(alt.dir, "skills"), "junction");
    const res = apply(ctx, ["alt"], { plugins: false });
    expect(res.failed).toEqual([]);
    const skills = path.join(alt.dir, "skills");
    expect(isLink(skills)).toBe(false);
    expect(fs.readFileSync(path.join(skills, "synced", "acct", "SKILL.md"), "utf8")).toBe("# acct");
    expect(isLink(path.join(skills, "review"))).toBe(true);
  });

  // Relative directory links need admin rights on Windows, where linkDir uses junctions anyway
  it.skipIf(process.platform === "win32")("keeps skills/synced from a relative skills link", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    write(path.join(home, "dotfiles-skills", "synced", "acct", "SKILL.md"), "# acct");
    fs.mkdirSync(alt.dir, { recursive: true });
    fs.symlinkSync(path.join("..", "dotfiles-skills"), path.join(alt.dir, "skills"));
    const res = apply(ctx, ["alt"], { plugins: false });
    expect(res.failed).toEqual([]);
    const synced = path.join(alt.dir, "skills", "synced", "acct", "SKILL.md");
    expect(fs.readFileSync(synced, "utf8")).toBe("# acct");
  });

  it("replaces a folder that sits where a shared file belongs", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    fs.mkdirSync(path.join(alt.dir, "skills", "notes.md"), { recursive: true });
    expect(
      sameFileContent(
        path.join(alt.dir, "skills", "notes.md"),
        path.join(home, ".claude", "skills", "notes.md"),
      ),
    ).toBe(false);
    const res = apply(ctx, ["alt"], { plugins: false });
    expect(res.failed).toEqual([]);
    expect(fs.readFileSync(path.join(alt.dir, "skills", "notes.md"), "utf8")).toBe("loose file");
  });

  it("copies the Claude account's plugins and shares them where the account lacks them", () => {
    // The account's plugins live in the profile's folder, one per id, with or without a manifest
    const synced = path.join(home, ".claude", "plugins", "synced", "org_user");
    write(
      path.join(synced, "a1b2", ".claude-plugin", "plugin.json"),
      JSON.stringify({ name: "design", description: "Design reviews" }),
    );
    write(path.join(synced, "a1b2", "skills", "critique", "SKILL.md"), "# critique");
    write(path.join(synced, "web-guide", "skills", "web", "SKILL.md"), "# web");
    fake.state.default.plugins = [
      { id: "tool@mkt", scope: "user", enabled: true },
      {
        id: "design@synced",
        scope: "synced",
        enabled: true,
        version: "1.2.0",
        installPath: path.join(synced, "a1b2"),
      },
      {
        id: "web-guide@synced",
        scope: "synced",
        enabled: true,
        version: "unknown",
        installPath: path.join(synced, "web-guide"),
      },
      { id: "quiet@synced", scope: "synced", enabled: false },
    ];

    capture(ctx);
    const stored = readJson(storeFile("plugins.json"));
    expect(stored.plugins).toEqual([
      "design@dummie-account",
      "tool@mkt",
      "web-guide@dummie-account",
    ]);
    expect(stored.marketplaces["dummie-account"]).toBe(storeFile("account-plugins"));
    expect(stored.skipped).toEqual([{ id: "quiet@synced", reason: "turned off in this profile" }]);
    const market = readJson(storeFile("account-plugins", ".claude-plugin", "marketplace.json"));
    expect(market.name).toBe("dummie-account");
    expect(market.plugins).toEqual([
      {
        name: "design",
        source: "./plugins/design",
        description: "Design reviews",
        version: "1.2.0",
      },
      { name: "web-guide", source: "./plugins/web-guide", strict: false },
    ]);
    expect(
      fs.existsSync(
        storeFile("account-plugins", "plugins", "design", "skills", "critique", "SKILL.md"),
      ),
    ).toBe(true);

    // The profile they came from already has them, so the matrix says shared and apply adds nothing
    const matrix = setupMatrix(ctx);
    const row = matrix.items.find((i) => i.id === "plugins/design@dummie-account");
    expect(row?.note).toBe("from the Claude account");
    expect(row?.cells.main).toBe("shared");
    expect(apply(ctx, ["main"], { dryRun: true }).applied.map((a) => a.summary)).not.toContain(
      "install plugin design@dummie-account",
    );

    // Another account gets the local marketplace and both copies
    const alt = addProfile(ctx, "alt");
    fs.mkdirSync(alt.dir, { recursive: true });
    const res = apply(ctx, ["alt"]);
    expect(res.failed).toEqual([]);
    expect(fake.calls).toContain(`add ${storeFile("account-plugins")} ${alt.dir}`);
    expect(fake.calls).toContain(`install design@dummie-account ${alt.dir}`);
    expect(fake.calls).toContain(`install web-guide@dummie-account ${alt.dir}`);

    // Profiles load these copies in place, so one the account drops stays on disk
    // and in the marketplace, but is no longer shared anew
    fake.state.default.plugins = fake.state.default.plugins.filter(
      (p) => p.id !== "web-guide@synced",
    );
    capture(ctx);
    expect(readJson(storeFile("plugins.json")).plugins).toEqual([
      "design@dummie-account",
      "tool@mkt",
    ]);
    const after = readJson(storeFile("account-plugins", ".claude-plugin", "marketplace.json"));
    expect(after.plugins.map((p: { name: string }) => p.name)).toEqual(["design", "web-guide"]);
    expect(
      fs.existsSync(
        storeFile("account-plugins", "plugins", "web-guide", "skills", "web", "SKILL.md"),
      ),
    ).toBe(true);
  });

  it("installs at user scope even when a project-scope copy exists", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    fs.mkdirSync(alt.dir, { recursive: true });
    fake.state[alt.dir] = {
      markets: [{ name: "mkt", source: "github", repo: "o/mkt" }],
      plugins: [{ id: "tool@mkt", scope: "project", enabled: true }],
    };
    const res = apply(ctx, ["alt"]);
    expect(res.applied.map((a) => a.summary)).toContain("install plugin tool@mkt");
  });

  it("reports actions that fail instead of hiding them in warnings", () => {
    capture(ctx);
    addProfile(ctx, "alt");
    const broken: Context = {
      ...ctx,
      cli: {
        ...fake.cli,
        installPlugin: () => {
          throw new Error("network down");
        },
      },
    };
    const res = apply(broken, ["alt"]);
    expect(res.failed).toEqual([
      { profile: "alt", summary: "install plugin tool@mkt", error: "network down" },
    ]);
    expect(res.warnings).toEqual([]);
  });

  it("does not treat inherited names as profiles", () => {
    const data = loadProfiles(ctx.home);
    expect(() => getProfile(data, "constructor")).toThrow(/Unknown profile/);
    expect(addProfile(ctx, "constructor").dir).toBe(path.join(home, ".claude-constructor"));
  });
});

describe("backups and restore", () => {
  it("records what an apply created and removes it again on restore", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    const res = apply(ctx, ["alt"], { plugins: false });
    expect(res.backups).toHaveLength(1);
    const id = path.basename(res.backups[0]);
    const manifest = readJson(path.join(res.backups[0], "manifest.json"));
    expect(manifest).toMatchObject({ version: 1, kind: "apply", profile: "alt", dir: alt.dir });
    expect(manifest.entries[0]).toEqual({ op: "path", path: alt.dir, kind: "dir" });

    const back = restoreBackup(ctx, id);
    expect(back.left).toEqual([]);
    expect(back.removed).toContain(`~${path.sep}.claude-alt`);
    // Everything went into the safety folder, and the empty profile folder is gone
    expect(fs.existsSync(alt.dir)).toBe(false);
    expect(back.safety && fs.existsSync(path.join(back.safety, "agents"))).toBe(true);
    expect(listBackups(ctx).find((b) => b.id === path.basename(back.safety ?? ""))?.kind).toBe(
      "safety",
    );
  });

  it("puts replaced folders and settings back and keeps the links it takes away", () => {
    capture(ctx);
    const main = path.join(home, ".claude");
    write(path.join(main, "settings.json"), '{"model":"sonnet"}');
    const res = apply(ctx, ["main"], { plugins: false });
    expect(isLink(path.join(main, "agents"))).toBe(true);

    const back = restoreBackup(ctx, path.basename(res.backups[0]));
    expect(isLink(path.join(main, "agents"))).toBe(false);
    expect(fs.readFileSync(path.join(main, "agents", "planner.md"), "utf8")).toBe("# planner");
    expect(readJson(path.join(main, "settings.json"))).toEqual({ model: "sonnet" });
    expect(isLink(path.join(back.safety ?? "", "agents"))).toBe(true);
    // The login and the rest of .claude.json are untouched
    expect(readJson(path.join(home, ".claude.json")).oauthAccount).toBeDefined();
  });

  it("leaves a file it created when it was changed afterwards", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    const res = apply(ctx, ["alt"], { plugins: false });
    write(path.join(alt.dir, "CLAUDE.md"), "edited by hand");
    const back = restoreBackup(ctx, path.basename(res.backups[0]));
    expect(back.left).toContainEqual({
      item: `~${path.sep}${path.join(".claude-alt", "CLAUDE.md")}`,
      reason: "it changed after the apply",
    });
    expect(fs.readFileSync(path.join(alt.dir, "CLAUDE.md"), "utf8")).toBe("edited by hand");
  });

  it("puts the MCP servers of .claude.json back without touching other keys", () => {
    capture(ctx);
    const file = path.join(home, ".claude.json");
    const before = readJson(file);
    writeJson(storeFile("mcp.json"), { mcpServers: { other: { type: "stdio", command: "x" } } });
    const res = apply(ctx, ["main"], { plugins: false });
    expect(Object.keys(readJson(file).mcpServers)).toEqual(["other"]);
    writeJson(file, { ...readJson(file), numStartups: 9 });
    restoreBackup(ctx, path.basename(res.backups[0]));
    expect(readJson(file)).toEqual({ ...before, numStartups: 9 });
  });

  it("restores a store snapshot and keeps the current store first", () => {
    capture(ctx);
    capture(ctx);
    const snap = listBackups(ctx).find((b) => b.kind === "store");
    expect(snap).toMatchObject({ label: "capture", restorable: true });
    write(storeFile("shared", "CLAUDE.md"), "changed");
    fs.rmSync(storeFile("mcp.json"));
    const back = restoreBackup(ctx, snap?.id ?? "");
    expect(fs.readFileSync(storeFile("shared", "CLAUDE.md"), "utf8")).toBe("# my rules");
    expect(fs.existsSync(storeFile("mcp.json"))).toBe(true);
    expect(fs.readFileSync(path.join(back.safety ?? "", "shared", "CLAUDE.md"), "utf8")).toBe(
      "changed",
    );
  });

  it("brings a linked skills folder back after apply made it a real one", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    const elsewhere = path.join(home, "dotfiles-skills");
    write(path.join(elsewhere, "synced", "acct", "SKILL.md"), "# acct");
    fs.mkdirSync(alt.dir, { recursive: true });
    fs.symlinkSync(elsewhere, path.join(alt.dir, "skills"), "junction");
    const res = apply(ctx, ["alt"], { plugins: false });
    const back = restoreBackup(ctx, path.basename(res.backups[0]));
    expect(back.left).toEqual([]);
    const skills = path.join(alt.dir, "skills");
    expect(isLink(skills)).toBe(true);
    expect(fs.realpathSync(skills)).toBe(fs.realpathSync(elsewhere));
  });

  it("refuses unknown ids, paths and backups made before manifests", () => {
    capture(ctx);
    fs.mkdirSync(storeFile("backups", "2026-01-01T00-00-00-000Z-main"), { recursive: true });
    expect(listBackups(ctx).find((b) => b.kind === "unknown")?.restorable).toBe(false);
    expect(() => restoreBackup(ctx, "2026-01-01T00-00-00-000Z-main")).toThrow(/cannot be restored/);
    expect(() => restoreBackup(ctx, "nope")).toThrow(/No backup named/);
    expect(() => restoreBackup(ctx, "../v2")).toThrow(/No backup named/);
  });
});
