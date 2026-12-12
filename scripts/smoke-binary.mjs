#!/usr/bin/env node
// Runs a built `dummie` binary through a few commands in a throwaway home.
//
//   node scripts/smoke-binary.mjs release/dummie-linux-x64

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const bin = path.resolve(process.argv[2] ?? "");
if (!process.argv[2] || !fs.existsSync(bin)) {
  console.error(`Binary not found: ${process.argv[2] ?? "(none given)"}`);
  process.exit(2);
}

const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const home = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-smoke-"));
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  DUMMIE_CLAUDE_HOME: path.join(home, ".dummie", "claude"),
};

let failed = 0;
function check(name, args, test) {
  const res = spawnSync(bin, args, { env, encoding: "utf8", cwd: home });
  const out = `${res.stdout ?? ""}${res.stderr ?? ""}`;
  let ok = false;
  try {
    ok = res.status === 0 && test(res.stdout ?? "");
  } catch {}
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) {
    failed++;
    console.log(`  exit ${res.status}${res.error ? ` (${res.error.message})` : ""}`);
    console.log(out.replace(/^/gm, "  "));
  }
}

const tree = path.join(home, "project");
fs.mkdirSync(path.join(tree, "src", "deep"), { recursive: true });
fs.writeFileSync(path.join(tree, "src", "index.ts"), "");
fs.writeFileSync(path.join(tree, "skip.log"), "");
fs.writeFileSync(path.join(tree, ".gitignore"), "*.log\n");

check("--version", ["--version"], (out) => out.trim() === version);
check("--help", ["--help"], (out) => out.includes("strucview") && out.includes("claude"));
check("info", ["info"], (out) => out.includes("standalone binary"));
const sv = ["strucview", "-n", "-d", tree, "-l", "la"];
check(
  "strucview --gitignore",
  [...sv, "-g"],
  (out) => out.includes("index.ts") && !out.includes("skip.log"),
);
check("strucview --json", [...sv, "--json"], (out) => {
  JSON.parse(out);
  return true;
});
// A minimal Claude Code setup: capture it, add a second profile, check both.
fs.mkdirSync(path.join(home, ".claude"), { recursive: true });
fs.writeFileSync(path.join(home, ".claude", "settings.json"), '{"theme":"dark"}\n');
fs.writeFileSync(path.join(home, ".claude", "CLAUDE.md"), "# notes\n");
check("claude capture", ["claude", "capture"], (out) => out.includes("CLAUDE.md"));
check("claude add", ["claude", "add", "alt"], (out) => out.includes("alt"));
check("claude status", ["claude", "status"], (out) => out.includes("main") && out.includes("alt"));
check(
  "profile got the shared files",
  ["--version"],
  () => fs.readFileSync(path.join(home, ".claude-alt", "CLAUDE.md"), "utf8") === "# notes\n",
);

fs.rmSync(home, { recursive: true, force: true });
if (failed > 0) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log(`All checks passed for ${path.basename(bin)}`);
