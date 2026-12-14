#!/usr/bin/env node
// Checks `dummie claude continue` against the real `claude` CLI, with no login.
//
//   npm run build && node scripts/e2e-continue.mjs [path/to/claude]
//
// Everything happens in a throwaway home with a clean environment, so no real
// profile, login or API key is read. Claude Code answers "Not logged in", but it
// writes the forked transcript before it calls the API, which is what we check:
// the copy lands in the target profile and the original is left byte-for-byte.

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "dist", "cli.js");
const which = spawnSync(process.platform === "win32" ? "where" : "which", ["claude"], {
  encoding: "utf8",
});
const found = process.argv[2] ?? which.stdout?.split(/\r?\n/)[0]?.trim();
// Absolute, because dummie looks it up from the throwaway work folder
const claude = found ? path.resolve(found) : undefined;
if (!claude || !fs.existsSync(claude)) {
  console.error("No claude CLI found: pass its path, or install Claude Code.");
  process.exit(2);
}
if (!fs.existsSync(cli)) {
  console.error("dist/cli.js is missing: run `npm run build` first.");
  process.exit(2);
}

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dummie-e2e-")));
const work = path.join(home, "work");
fs.mkdirSync(work);
const id = "3f2a1b9c-0000-4000-8000-000000000000";
const folder = path.join(home, ".claude", "projects", work.replace(/[^A-Za-z0-9]/g, "-"));
fs.mkdirSync(folder, { recursive: true });
const original = path.join(folder, `${id}.jsonl`);
const base = { isSidechain: false, userType: "external", cwd: work, sessionId: id, gitBranch: "" };
fs.writeFileSync(
  original,
  [
    {
      ...base,
      parentUuid: null,
      type: "user",
      message: { role: "user", content: "Fix the flaky upload test" },
      uuid: "aaaaaaaa-0000-4000-8000-000000000001",
      timestamp: "2026-01-01T00:00:00.000Z",
    },
    {
      ...base,
      parentUuid: "aaaaaaaa-0000-4000-8000-000000000001",
      type: "assistant",
      message: {
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude",
        content: [{ type: "text", text: "Looking at it." }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
      uuid: "aaaaaaaa-0000-4000-8000-000000000002",
      timestamp: "2026-01-01T00:00:01.000Z",
    },
  ]
    .map((e) => JSON.stringify(e))
    .join("\n") + "\n",
);
const hash = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const before = hash(original);

// A clean environment: no login variables, no CLAUDE_CONFIG_DIR from this shell
const env = {
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot,
  HOME: home,
  USERPROFILE: home,
  DUMMIE_CLAUDE_HOME: path.join(home, ".dummie", "claude"),
  DUMMIE_CLAUDE_BIN: claude,
  DUMMIE_CONFIG: path.join(home, "no-config.json"),
};
const run = (args) =>
  spawnSync(process.execPath, [cli, ...args], {
    cwd: work,
    env,
    encoding: "utf8",
    input: "",
    timeout: 120000,
  });

let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed = true;
};

check(run(["claude", "add", "alt", "--no-apply"]).status === 0, "add profile alt");
const res = run(["claude", "continue", "alt", "--", "-p", "go on"]);
check(
  res.stderr.includes('Continuing "Fix the flaky upload test"'),
  "continue picks the conversation",
);

const altProjects = path.join(home, ".claude-alt", "projects");
const copies = fs.existsSync(altProjects)
  ? fs
      .readdirSync(altProjects, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".jsonl"))
  : [];
check(copies.length === 1 && !copies[0].includes(id), "a copy with a new id is in alt");
check(
  copies.length === 1 &&
    fs
      .readFileSync(path.join(altProjects, copies[0]), "utf8")
      .includes("Fix the flaky upload test"),
  "the copy holds the conversation",
);
check(hash(original) === before, "the original is unchanged");

fs.rmSync(home, { recursive: true, force: true });
if (failed) {
  console.error(res.stdout, res.stderr);
  process.exit(1);
}
