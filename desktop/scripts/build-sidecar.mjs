#!/usr/bin/env node
// Builds the `dummie` binary that the app runs as its core, and puts it where Tauri
// looks for sidecars: src-tauri/binaries/dummie-<rust target>[.exe].
//
//   node scripts/build-sidecar.mjs                       # this machine
//   node scripts/build-sidecar.mjs aarch64-apple-darwin  # another target
//
// Needs `bun` on PATH and `npm ci` in the repository root.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktop = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.join(desktop, "..");

/** Rust target triple to the name the CLI's binary build uses. */
const TARGETS = {
  "x86_64-unknown-linux-gnu": "linux-x64",
  "aarch64-unknown-linux-gnu": "linux-arm64",
  "x86_64-apple-darwin": "darwin-x64",
  "aarch64-apple-darwin": "darwin-arm64",
  "x86_64-pc-windows-msvc": "windows-x64",
  "aarch64-pc-windows-msvc": "windows-arm64",
};

function hostTriple() {
  const info = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
  const line = info.split("\n").find((l) => l.startsWith("host:"));
  if (!line) throw new Error("rustc -vV did not name the host target");
  return line.slice("host:".length).trim();
}

const triple = process.argv[2] ?? hostTriple();
const target = TARGETS[triple];
if (!target) {
  throw new Error(`No sidecar for "${triple}". Known: ${Object.keys(TARGETS).join(", ")}`);
}

execFileSync(process.execPath, [path.join(root, "scripts", "build-binaries.mjs"), target], {
  stdio: "inherit",
  cwd: root,
});

const exe = target.startsWith("windows") ? ".exe" : "";
const from = path.join(root, "release", `dummie-${target}${exe}`);
const to = path.join(desktop, "src-tauri", "binaries", `dummie-${triple}${exe}`);
fs.mkdirSync(path.dirname(to), { recursive: true });
fs.copyFileSync(from, to);
if (!exe) fs.chmodSync(to, 0o755);
console.log(`Sidecar: ${path.relative(desktop, to)}`);
