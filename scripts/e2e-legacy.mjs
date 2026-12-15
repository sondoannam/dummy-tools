#!/usr/bin/env node
// Checks that dummie 2.x cannot change a schema 2 store (plan 2026-12-15-desktop-app,
// core item 3). Needs a 2.x CLI, for example from npm:
//
//   npm install --prefix /tmp/old dummie-tools@2.1.1
//   npm run build && node scripts/e2e-legacy.mjs /tmp/old/node_modules/dummie-tools/dist/cli.js
//
// Everything happens in a throwaway home with a clean environment and no `claude`.

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const newCli = path.join(root, "dist", "cli.js");
const oldCli = process.argv[2] && path.resolve(process.argv[2]);
if (!oldCli || !fs.existsSync(oldCli)) {
  console.error("Pass the path of a dummie 2.x dist/cli.js.");
  process.exit(2);
}
if (!fs.existsSync(newCli)) {
  console.error("dist/cli.js is missing: run `npm run build` first.");
  process.exit(2);
}

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dummie-legacy-")));
const store = path.join(home, ".dummie", "claude");
const v2 = path.join(store, "v2");
const main = path.join(home, ".claude");
const env = {
  PATH: process.env.PATH,
  HOME: home,
  USERPROFILE: home,
  DUMMIE_CLAUDE_HOME: store,
  DUMMIE_CLAUDE_BIN: path.join(home, "no-claude"),
  DUMMIE_CONFIG: path.join(home, "no-config.json"),
};

let failed = false;
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed = true;
};
const run = (cli, args) => {
  const res = spawnSync(process.execPath, [cli, "claude", ...args], { encoding: "utf8", env });
  return { code: res.status, out: `${res.stdout}${res.stderr}` };
};
const oldRun = (...args) => run(oldCli, args);
const newRun = (...args) => run(newCli, args);
const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/** Hash of every file, link and folder under dir, by relative path. */
function treeHash(dir) {
  const hash = crypto.createHash("sha256");
  const walk = (d) => {
    for (const name of fs.readdirSync(d).sort()) {
      const p = path.join(d, name);
      const st = fs.lstatSync(p);
      hash.update(path.relative(dir, p));
      if (st.isSymbolicLink()) hash.update(`->${fs.readlinkSync(p)}`);
      else if (st.isDirectory()) walk(p);
      else hash.update(fs.readFileSync(p));
    }
  };
  walk(dir);
  return hash.digest("hex");
}

try {
  fs.mkdirSync(path.join(main, "agents"), { recursive: true });
  fs.writeFileSync(path.join(main, "agents", "planner.md"), "# planner");
  fs.writeFileSync(path.join(main, "CLAUDE.md"), "# rules");

  // A store made by 2.x, then opened by this version
  check(oldRun("capture").code === 0, "2.x captures");
  check(oldRun("add", "alt").code === 0, "2.x adds alt");
  const status = newRun("status");
  check(status.code === 0, "this version opens the 2.x store");
  check(fs.existsSync(path.join(v2, "shared", "agents", "planner.md")), "the store moved into v2/");
  check(
    Object.keys(readJson(path.join(v2, "profiles.json")).profiles).join() === "main,alt",
    "profiles kept",
  );
  check(
    Object.keys(readJson(path.join(store, "profiles.json")).profiles).length === 0,
    "2.x is left an empty profiles.json",
  );

  // 2.x now works only on the old layout
  const before = treeHash(v2);
  oldRun("status");
  check(oldRun("add", "other").code === 0, "2.x can still add a profile of its own");
  oldRun("apply");
  // With no profiles to read, 2.x capture finds no "main" and stops; run it anyway
  oldRun("capture");
  oldRun("apply");
  check(treeHash(v2) === before, "nothing under v2/ changed");
  check(
    fs.readlinkSync(path.join(home, ".claude-alt", "agents")).startsWith(path.join(v2, "shared")),
    "alt still links into v2/",
  );

  // This version sees the leftovers, says so and does not use them
  const after = newRun("status");
  check(/dummie 2\.1 or older wrote/.test(after.out), "status warns about the 2.x files");
  check(!after.out.includes("other"), "the profile 2.x added is not used");
  check(newRun("apply", "--no-plugins").code === 0, "apply still works");
  check(
    fs.readlinkSync(path.join(main, "agents")).startsWith(path.join(v2, "shared")),
    "main links into v2/, not the old layout",
  );
} finally {
  fs.rmSync(home, { recursive: true, force: true });
}

if (failed) process.exit(1);
console.log("2.x cannot change the schema 2 store.");
