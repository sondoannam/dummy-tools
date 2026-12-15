import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClaudeCli } from "../src/claude/cli";
import {
  addProfile,
  apply,
  type Context,
  capture,
  restoreBackup,
  setLabel,
  setShare,
} from "../src/claude/ops";
import { accountOf, setupMatrix } from "../src/claude/setup";
import { changeRule, isShared } from "../src/claude/share";
import { getProfile, loadProfiles } from "../src/claude/store";

const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};
const writeJson = (file: string, value: unknown) => write(file, JSON.stringify(value, null, 2));
const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const isLink = (p: string) => fs.lstatSync(p).isSymbolicLink();

describe("share rules", () => {
  it("shares everything without a rule, and groups cover their entries", () => {
    expect(isShared(undefined, "skills/a")).toBe(true);
    const rule = { skip: ["skills", "mcp/x"], include: ["skills/b"] };
    expect(isShared(rule, "skills/a")).toBe(false);
    expect(isShared(rule, "skills/b")).toBe(true);
    expect(isShared(rule, "mcp/x")).toBe(false);
    expect(isShared(rule, "mcp/y")).toBe(true);
    expect(isShared(rule, "agents")).toBe(true);
  });

  it("changes one item, or a group and its exceptions together", () => {
    let rule = changeRule(undefined, "skills/a", false);
    expect(rule).toEqual({ skip: ["skills/a"] });
    rule = changeRule(rule, "skills", false);
    expect(rule).toEqual({ skip: ["skills"] });
    rule = changeRule(rule, "skills/b", true);
    expect(rule).toEqual({ skip: ["skills"], include: ["skills/b"] });
    rule = changeRule(rule, "skills/b", false);
    expect(rule).toEqual({ skip: ["skills"] });
    expect(changeRule(rule, "skills", true)).toBeUndefined();
  });
});

describe("selective sharing", () => {
  let home: string;
  let ctx: Context;
  let calls: string[];
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-share-"));
    process.env.HOME = home;
    process.env.USERPROFILE = home;
    const main = path.join(home, ".claude");
    write(path.join(main, "skills", "review", "SKILL.md"), "# review");
    write(path.join(main, "skills", "notes", "SKILL.md"), "# notes");
    write(path.join(main, "agents", "planner.md"), "# planner");
    write(path.join(main, "CLAUDE.md"), "# my rules");
    writeJson(path.join(main, "settings.json"), {
      model: "opus",
      enabledPlugins: { "tool@mkt": true, "lint@mkt": true },
    });
    writeJson(path.join(home, ".claude.json"), {
      oauthAccount: { emailAddress: "me@example.com", organizationName: "Home", uuid: "x" },
      mcpServers: {
        docs: { type: "http", url: "https://example.com/mcp" },
        db: { command: "db-mcp" },
      },
    });
    calls = [];
    const cli: ClaudeCli = {
      listMarketplaces: () => [{ name: "mkt", source: "github", repo: "o/mkt" }],
      listPlugins: (env) =>
        env.CLAUDE_CONFIG_DIR
          ? []
          : [
              { id: "tool@mkt", scope: "user", enabled: true },
              { id: "lint@mkt", scope: "user", enabled: true },
            ],
      addMarketplace: (source, env) => calls.push(`add ${source} ${env.CLAUDE_CONFIG_DIR}`),
      installPlugin: (id, env) => calls.push(`install ${id} ${env.CLAUDE_CONFIG_DIR}`),
    };
    ctx = { home: path.join(home, ".dummie", "claude"), cli, log: () => {} };
  });

  afterEach(() => {
    process.env.HOME = saved.HOME;
    process.env.USERPROFILE = saved.USERPROFILE;
    fs.rmSync(home, { recursive: true, force: true });
  });

  it("lists the store with each profile's state and where it was captured", () => {
    capture(ctx);
    addProfile(ctx, "alt");
    const before = setupMatrix(ctx);
    expect(before.captured?.from).toBe("main");
    expect(before.items.map((i) => i.id)).toEqual([
      "CLAUDE.md",
      "agents",
      "skills/notes",
      "skills/review",
      "settings",
      "mcp/db",
      "mcp/docs",
      "plugins/lint@mkt",
      "plugins/tool@mkt",
    ]);
    const cells = (m: typeof before, id: string) => m.items.find((i) => i.id === id)?.cells;
    // main still holds its own folders; alt has nothing yet
    expect(cells(before, "agents")).toEqual({ main: "differs", alt: "missing" });
    expect(cells(before, "CLAUDE.md")).toEqual({ main: "shared", alt: "missing" });
    expect(cells(before, "mcp/docs")).toEqual({ main: "shared", alt: "missing" });

    apply(ctx, ["main", "alt"], { plugins: false });
    const after = setupMatrix(ctx);
    for (const item of after.items.filter((i) => !i.id.startsWith("plugins/"))) {
      expect(item.cells, item.id).toEqual({ main: "shared", alt: "shared" });
    }
    expect(cells(after, "plugins/tool@mkt")).toEqual({ main: "shared", alt: "missing" });
  });

  it("turns an item a profile stops sharing into its own copy, and undoes that", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    apply(ctx, ["alt"], { plugins: false });
    expect(isLink(path.join(alt.dir, "skills", "review"))).toBe(true);

    setShare(ctx, "alt", "skills/review", false);
    expect(getProfile(loadProfiles(ctx.home), "alt").share).toEqual({ skip: ["skills/review"] });
    const cell = () => setupMatrix(ctx).items.find((i) => i.id === "skills/review")?.cells.alt;
    expect(cell()).toBe("local");

    const res = apply(ctx, ["alt"], { plugins: false });
    expect(res.applied.map((a) => a.summary)).toEqual([
      `keep ${path.join("skills", "review")} as an own copy (the link is kept in backup)`,
    ]);
    const review = path.join(alt.dir, "skills", "review");
    expect(isLink(review)).toBe(false);
    expect(fs.readFileSync(path.join(review, "SKILL.md"), "utf8")).toBe("# review");
    // Edits in the own copy stay out of the store
    write(path.join(review, "SKILL.md"), "# mine");
    expect(
      fs.readFileSync(path.join(ctx.home, "v2", "shared", "skills", "review", "SKILL.md"), "utf8"),
    ).toBe("# review");
    expect(apply(ctx, ["alt"], { plugins: false }).applied).toEqual([]);

    restoreBackup(ctx, path.basename(res.backups[0]));
    expect(isLink(review)).toBe(true);
  });

  it("keeps a profile's own MCP servers and plugins out of what it does not share", () => {
    capture(ctx);
    const alt = addProfile(ctx, "alt");
    writeJson(path.join(alt.dir, ".claude.json"), { mcpServers: { db: { command: "own-db" } } });
    setShare(ctx, "alt", "mcp/db", false);
    setShare(ctx, "alt", "plugins/lint@mkt", false);

    apply(ctx, ["alt"]);
    expect(readJson(path.join(alt.dir, ".claude.json")).mcpServers).toEqual({
      docs: { type: "http", url: "https://example.com/mcp" },
      db: { command: "own-db" },
    });
    expect(calls).toContain(`install tool@mkt ${alt.dir}`);
    expect(calls).not.toContain(`install lint@mkt ${alt.dir}`);

    // Skipping the whole group drops its marketplace too
    calls.length = 0;
    const beta = addProfile(ctx, "beta");
    setShare(ctx, "beta", "plugins", false);
    setShare(ctx, "beta", "settings", false);
    apply(ctx, ["beta"]);
    expect(calls).toEqual([]);
    expect(fs.existsSync(path.join(beta.dir, "settings.json"))).toBe(false);
  });

  it("refuses items the store does not hold", () => {
    capture(ctx);
    expect(() => setShare(ctx, "main", "skills/nope", false)).toThrow(/Nothing called/);
    expect(() => setShare(ctx, "ghost", "agents", false)).toThrow(/Unknown profile/);
  });

  it("keeps a label and reads only the account's address and organization", () => {
    const main = getProfile(loadProfiles(ctx.home), "main");
    expect(accountOf(main)).toBe("me@example.com (Home)");
    expect(setLabel(ctx, "main", "  Work  ").label).toBe("Work");
    expect(getProfile(loadProfiles(ctx.home), "main").label).toBe("Work");
    expect(setLabel(ctx, "main", "").label).toBeUndefined();
    const alt = addProfile(ctx, "alt");
    expect(accountOf(alt)).toBeUndefined();
  });
});
