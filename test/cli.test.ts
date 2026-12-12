import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { makeTree } from "./helpers";

// Runs the built CLI: `npm run build` must run first (CI does this).
const cli = path.join(__dirname, "..", "dist", "cli.js");
const run = (args: string[], input?: string) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input, timeout: 15000 });
const tracer = path.join(__dirname, "fixtures", "trace-require.cjs");
const runTraced = (args: string[]) =>
  spawnSync(process.execPath, ["-r", tracer, cli, ...args], { encoding: "utf8", timeout: 15000 });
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

  it("lists the commands in --help but hides the deprecated browser-detect", () => {
    const res = run(["--help"]);
    expect(res.status).toBe(0);
    for (const cmd of ["strucview", "translate", "info", "version-check"]) {
      expect(res.stdout).toContain(cmd);
    }
    expect(res.stdout).not.toContain("browser-detect");
  });

  it("keeps browser-detect as a no-op so old scripts still work", () => {
    const res = run(["browser-detect"]);
    expect(res.status).toBe(0);
    expect(res.stdout).toMatch(/no longer needed/);
  });

  it("does not load the translate dependency for --help or strucview", () => {
    const root = makeTree(["src/a.ts"]);
    for (const args of [["--help"], ["strucview", "-n", "-d", root]]) {
      const res = runTraced(args);
      expect(res.status).toBe(0);
      expect(res.stderr).toContain("TRANSLATE_DEP_LOADED=false");
    }
  });
});
