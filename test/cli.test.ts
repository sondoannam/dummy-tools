import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { makeTree } from "./helpers";

// Runs the built CLI: `npm run build` must run first (CI does this).
const cli = path.join(__dirname, "..", "dist", "cli.js");
// A config file on the machine running the tests must not change the results
const noConfig = path.join(os.tmpdir(), "dummie-no-config.json");
// --debug and --quiet set these; one left in the shell would change every run
const plainOutput = { DUMMIE_DEBUG: "", DUMMIE_QUIET: "" };
const run = (args: string[], input?: string) =>
  spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    input,
    timeout: 15000,
    env: { ...process.env, ...plainOutput, DUMMIE_CONFIG: noConfig },
  });
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));

describe("dummie CLI (built)", () => {
  beforeAll(() => {
    if (!fs.existsSync(cli)) throw new Error("dist/cli.js missing: run `npm run build` first");
  });

  it("prints the tree when stdin is not a terminal (no prompt, no empty output)", () => {
    const root = makeTree(["node_modules/x/", "src/a.ts"]);
    const res = run(["strucview", "-d", root], "");
    expect(res.status).toBe(0);
    expect(res.stdout).not.toContain("Skip directory");
    expect(res.stdout).toContain("a.ts");
    expect(res.stdout).not.toContain("node_modules");
  });

  it("rejects an invalid level", () => {
    const res = run(["strucview", "-l", "2abc"]);
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/Level must be/);
  });

  it("exits cleanly when the reader closes early (EPIPE)", () => {
    // Many nested dirs: the old code wrote line by line between awaits and crashed here
    const many = Array.from({ length: 300 }, (_, i) => `d${i}/f.txt`);
    const root = makeTree(many);
    const shell = process.platform === "win32" ? undefined : "/bin/sh";
    if (!shell) return; // `head` is not available on Windows runners
    const res = spawnSync(
      shell,
      ["-c", `"${process.execPath}" "${cli}" strucview -n -d "${root}" | head -1`],
      {
        encoding: "utf8",
      },
    );
    expect(res.stderr).not.toContain("EPIPE");
  });

  it("prints the package version", () => {
    const res = run(["--version"]);
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe(pkg.version);
  });

  it("lists the commands in --help", () => {
    const res = run(["--help"]);
    expect(res.status).toBe(0);
    for (const cmd of ["strucview", "info", "version-check", "claude"]) {
      expect(res.stdout).toContain(cmd);
    }
  });

  it("reports the npm install in info, not the standalone binary", () => {
    const res = run(["info"]);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain(`Version: ${pkg.version}`);
    expect(res.stdout).toContain("Node Version");
    expect(res.stdout).not.toContain("standalone");
  });

  it("no longer has translate or browser-detect", () => {
    for (const cmd of ["translate", "browser-detect"]) {
      const res = run([cmd, "hello"]);
      expect(res.status).not.toBe(0);
      expect(res.stderr).toMatch(/unknown command/);
    }
  });
});

describe("dummie claude (built)", () => {
  /** Run the CLI with a temp home, so ~/.claude and the store are fakes. */
  const runIn = (home: string, args: string[], extraEnv: NodeJS.ProcessEnv = {}) =>
    spawnSync(process.execPath, [cli, ...args], {
      encoding: "utf8",
      timeout: 15000,
      env: {
        ...process.env,
        ...plainOutput,
        HOME: home,
        USERPROFILE: home,
        CLAUDE_CONFIG_DIR: "",
        DUMMIE_CLAUDE_HOME: path.join(home, ".dummie", "claude"),
        // No real claude in tests: plugins are skipped with a warning
        DUMMIE_CLAUDE_BIN: path.join(home, "no-claude"),
        DUMMIE_CONFIG: noConfig,
        ...extraEnv,
      },
    });

  it("captures, adds a profile and reports it in sync", () => {
    const home = makeTree([".claude/agents/a.md", ".claude/CLAUDE.md"]);
    let res = runIn(home, ["claude", "capture"]);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("+ agents/");
    expect(res.stderr).toContain("Plugins not captured");

    res = runIn(home, ["claude", "add", "alt"]);
    expect(res.status).toBe(0);
    expect(fs.lstatSync(path.join(home, ".claude-alt", "agents")).isSymbolicLink()).toBe(true);

    res = runIn(home, ["claude", "status"]);
    expect(res.status).toBe(0);
    expect(res.stdout).toMatch(/alt\s+\S+\.claude-alt\s+not signed in, in sync/);
  });

  it("keeps an own copy of what a profile stops sharing", () => {
    const home = makeTree([".claude/agents/a.md", ".claude/CLAUDE.md"]);
    expect(runIn(home, ["claude", "capture"]).status).toBe(0);
    expect(runIn(home, ["claude", "add", "alt"]).status).toBe(0);
    let res = runIn(home, ["claude", "share", "alt", "--skip", "agents"]);
    expect(res.status).toBe(0);
    expect(res.stdout).toMatch(/agents\s+own copy/);
    expect(res.stdout).toMatch(/CLAUDE\.md\s+shared/);
    expect(runIn(home, ["claude", "apply", "alt"]).status).toBe(0);
    expect(fs.lstatSync(path.join(home, ".claude-alt", "agents")).isDirectory()).toBe(true);
    expect(fs.existsSync(path.join(home, ".claude-alt", "agents", "a.md"))).toBe(true);
    res = runIn(home, ["claude", "share", "alt", "--skip", "nothing"]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Nothing called "nothing"');
  });

  it("records usage through the status line and puts the old one back", () => {
    const home = makeTree([".claude/CLAUDE.md"]);
    fs.writeFileSync(
      path.join(home, ".claude", "settings.json"),
      JSON.stringify({ statusLine: { type: "command", command: "echo mine" } }),
    );
    let res = runIn(home, ["claude", "usage", "main", "--on"]);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('Recording usage for "main"');
    const shim = path.join(
      home,
      ".dummie",
      "bin",
      process.platform === "win32" ? "dummie.cmd" : "dummie",
    );
    expect(fs.existsSync(shim)).toBe(true);

    const statusInput = JSON.stringify({
      rate_limits: { five_hour: { used_percentage: 37, resets_at: 4_000_000_000 } },
    });
    const started = Date.now();
    const line = spawnSync(process.execPath, [cli, "claude", "statusline"], {
      encoding: "utf8",
      input: statusInput,
      timeout: 15000,
      env: {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        CLAUDE_CONFIG_DIR: "",
        DUMMIE_CLAUDE_HOME: path.join(home, ".dummie", "claude"),
        DUMMIE_CONFIG: noConfig,
      },
    });
    const took = Date.now() - started;
    expect(line.status).toBe(0);
    expect(line.stdout.trim()).toBe("mine");
    // Loose bound for slow CI machines; the time is printed for the plan's budget
    expect(took).toBeLessThan(5000);
    console.log(`status line took ${took} ms`);

    res = runIn(home, ["claude", "usage"]);
    expect(res.stdout).toMatch(/main\n\s+5-hour: 37%/);
    res = runIn(home, ["claude", "usage", "main", "--off"]);
    expect(res.status).toBe(0);
    expect(
      JSON.parse(fs.readFileSync(path.join(home, ".claude", "settings.json"), "utf8")).statusLine,
    ).toEqual({ type: "command", command: "echo mine" });
  });

  it("starts claude with the profile's config dir and passes arguments through", () => {
    const home = makeTree([".claude/"]);
    const isWin = process.platform === "win32";
    const fake = path.join(home, isWin ? "fake-claude.cmd" : "fake-claude");
    fs.writeFileSync(
      fake,
      isWin
        ? "@echo off\r\necho CFG=[%CLAUDE_CONFIG_DIR%] ARGS=%*\r\nexit /b 3\r\n"
        : '#!/bin/sh\necho "CFG=[$CLAUDE_CONFIG_DIR] ARGS=$*"\nexit 3\n',
    );
    fs.chmodSync(fake, 0o755);
    expect(runIn(home, ["claude", "add", "alt", "--no-apply"]).status).toBe(0);

    const res = runIn(home, ["claude", "run", "alt", "--", "--model", "opus"], {
      DUMMIE_CLAUDE_BIN: fake,
    });
    expect(res.status).toBe(3);
    expect(res.stdout).toContain(`CFG=[${path.join(home, ".claude-alt")}]`);
    expect(res.stdout).toContain("ARGS=--model opus");

    const main = runIn(home, ["claude", "run", "main"], {
      DUMMIE_CLAUDE_BIN: fake,
      CLAUDE_CONFIG_DIR: "/elsewhere",
    });
    expect(main.stdout).toContain("CFG=[]");
  });

  it("lists conversations here and continues one from another profile as a copy", () => {
    const home = fs.realpathSync(makeTree([".claude/", "work/proj/"]));
    const work = path.join(home, "work", "proj");
    const id = "3f2a1b9c-0000-4000-8000-000000000000";
    const folder = path.join(home, ".claude", "projects", work.replace(/[^A-Za-z0-9]/g, "-"));
    fs.mkdirSync(folder, { recursive: true });
    const transcript = path.join(folder, `${id}.jsonl`);
    const entry = {
      type: "user",
      sessionId: id,
      cwd: work,
      message: { role: "user", content: "Fix the flaky upload test" },
    };
    const reply = { type: "assistant", sessionId: id, message: { content: "ok ".repeat(80) } };
    fs.writeFileSync(transcript, `${JSON.stringify(entry)}\n${JSON.stringify(reply)}\n`);
    const before = fs.readFileSync(transcript, "utf8");

    const isWin = process.platform === "win32";
    const fake = path.join(home, isWin ? "fake-claude.cmd" : "fake-claude");
    fs.writeFileSync(
      fake,
      isWin
        ? "@echo off\r\necho CFG=[%CLAUDE_CONFIG_DIR%] DIR=[%CD%] ARGS=%*\r\n"
        : '#!/bin/sh\necho "CFG=[$CLAUDE_CONFIG_DIR] DIR=[$(pwd)] ARGS=$*"\n',
    );
    fs.chmodSync(fake, 0o755);
    expect(runIn(home, ["claude", "add", "alt", "--no-apply"]).status).toBe(0);

    const inWork = (args: string[]) =>
      spawnSync(process.execPath, [cli, ...args], {
        encoding: "utf8",
        timeout: 15000,
        cwd: work,
        env: {
          ...process.env,
          ...plainOutput,
          ...plainOutput,
          HOME: home,
          USERPROFILE: home,
          CLAUDE_CONFIG_DIR: "",
          DUMMIE_CLAUDE_HOME: path.join(home, ".dummie", "claude"),
          DUMMIE_CLAUDE_BIN: fake,
          DUMMIE_CONFIG: noConfig,
        },
      });

    let res = inWork(["claude", "sessions"]);
    expect(res.status).toBe(0);
    expect(res.stdout).toMatch(/main\s+3f2a1b9c\s+/);
    expect(res.stdout).toContain("Fix the flaky upload test");

    res = inWork(["claude", "continue", "alt", "--", "--model", "opus"]);
    expect(res.status).toBe(0);
    expect(res.stderr).toContain('Continuing "Fix the flaky upload test" (3f2a1b9c');
    expect(res.stdout).toContain(`CFG=[${path.join(home, ".claude-alt")}]`);
    expect(res.stdout).toContain(`ARGS=--resume ${transcript} --fork-session --model opus`);

    res = inWork(["claude", "continue", "alt", "3f2a", "--from", "main", "--dry-run"]);
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe(`claude --resume ${transcript} --fork-session`);

    // A prompt after -- that matches the target's name is still a prompt
    res = inWork(["claude", "continue", "alt", "--dry-run", "--", "alt"]);
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe(`claude --resume ${transcript} --fork-session alt`);

    res = inWork(["claude", "continue", "alt", "3f2a", "-f", "main", "--dry-run", "--", "3f2a"]);
    expect(res.stdout.trim()).toBe(`claude --resume ${transcript} --fork-session 3f2a`);

    // --quiet keeps the output and drops the side notes
    res = inWork(["-q", "claude", "continue", "alt", "--dry-run"]);
    expect(res.status).toBe(0);
    expect(res.stderr).toBe("");
    expect(res.stdout.trim()).toBe(`claude --resume ${transcript} --fork-session`);

    res = inWork(["claude", "sessions", "--limit", "3abc"]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("--limit takes a whole number");

    res = inWork(["claude", "continue", "main"]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("No saved conversation for");

    expect(fs.readFileSync(transcript, "utf8")).toBe(before);
  });

  it("fails clearly for an unknown profile", () => {
    const home = makeTree([".claude/"]);
    const res = runIn(home, ["claude", "env", "nope"]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('Unknown profile "nope"');
    expect(res.stderr).not.toMatch(/^\s+at /m);

    const debug = runIn(home, ["--debug", "claude", "env", "nope"]);
    expect(debug.status).toBe(1);
    expect(debug.stderr).toContain('Error: Unknown profile "nope"');
    expect(debug.stderr).toMatch(/^\s+at /m);
  });
});

describe("strucview flags and config (built)", () => {
  const runWith = (args: string[], config?: unknown) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-cfg-"));
    const file = path.join(dir, "config.json");
    if (config !== undefined) fs.writeFileSync(file, JSON.stringify(config));
    return spawnSync(process.execPath, [cli, ...args], {
      encoding: "utf8",
      timeout: 15000,
      env: { ...process.env, ...plainOutput, DUMMIE_CONFIG: file },
    });
  };

  it("takes defaults from the config file and lets flags win", () => {
    const root = makeTree(["a/b/c.txt", "x.log"]);
    fs.writeFileSync(path.join(root, ".gitignore"), "*.log\n");
    const config = { strucview: { level: 1, gitignore: true, format: "md" } };

    let res = runWith(["strucview", "-d", root], config);
    expect(res.status).toBe(0);
    expect(res.stdout.startsWith("```text")).toBe(true);
    expect(res.stdout).toContain("[...]");
    expect(res.stdout).not.toContain("x.log");

    res = runWith(["strucview", "-d", root, "-l", "la", "--no-gitignore", "--json"], config);
    expect(res.status).toBe(0);
    const tree = JSON.parse(res.stdout);
    expect(tree.children.map((c: { name: string }) => c.name)).toContain("x.log");
    expect(JSON.stringify(tree)).toContain("c.txt");
  });

  it("refuses --md together with --json, and a broken config", () => {
    const root = makeTree(["a.txt"]);
    let res = runWith(["strucview", "-d", root, "--md", "--json"]);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("only one of --md and --json");

    res = runWith(["strucview", "-d", root], { strucview: { level: true } });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("strucview.level");
  });
});
