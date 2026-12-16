#!/usr/bin/env node
// Builds the `dummie` binary that the app runs as its core, and puts it where Tauri
// looks for sidecars: src-tauri/binaries/dummie-<rust target>[.exe].
//
//   node scripts/build-sidecar.mjs                       # this machine
//   node scripts/build-sidecar.mjs aarch64-apple-darwin  # another target
//   node scripts/build-sidecar.mjs universal-apple-darwin  # both Macs, joined with lipo,
//                                                        # plus each half for Tauri's per-arch builds
//
// Needs `bun` on PATH and `npm ci` in the repository root; on macOS the binaries are
// signed ad hoc with the CLI's entitlements, as the CLI's own release does.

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

const UNIVERSAL = "universal-apple-darwin";

const triple = process.argv[2] ?? hostTriple();
const targets =
  triple === UNIVERSAL
    ? [TARGETS["x86_64-apple-darwin"], TARGETS["aarch64-apple-darwin"]]
    : [TARGETS[triple]];
if (!targets[0]) {
  const known = [...Object.keys(TARGETS), UNIVERSAL].join(", ");
  throw new Error(`No sidecar for "${triple}". Known: ${known}`);
}

execFileSync(process.execPath, [path.join(root, "scripts", "build-binaries.mjs"), ...targets], {
  stdio: "inherit",
  cwd: root,
});

/** Ad hoc signature, so the binary runs on Apple silicon and keeps the JIT it needs. */
function sign(file) {
  if (process.platform !== "darwin") return;
  const entitlements = path.join(root, "scripts", "entitlements.plist");
  execFileSync("codesign", ["--force", "--sign", "-", "--entitlements", entitlements, file], {
    stdio: "inherit",
  });
}

const exe = targets[0].startsWith("windows") ? ".exe" : "";
const built = targets.map((t) => path.join(root, "release", `dummie-${t}${exe}`));
const to = path.join(desktop, "src-tauri", "binaries", `dummie-${triple}${exe}`);
fs.mkdirSync(path.dirname(to), { recursive: true });
if (triple === UNIVERSAL) {
  // Tauri builds each Mac separately before joining them, and each of those builds
  // looks for its own sidecar, so both halves stay beside the joined one.
  const halves = ["x86_64-apple-darwin", "aarch64-apple-darwin"];
  for (const [i, file] of built.entries()) {
    sign(file);
    const half = path.join(path.dirname(to), `dummie-${halves[i]}`);
    fs.copyFileSync(file, half);
    fs.chmodSync(half, 0o755);
  }
  execFileSync("lipo", ["-create", "-output", to, ...built], { stdio: "inherit" });
} else {
  fs.copyFileSync(built[0], to);
}
if (!exe) fs.chmodSync(to, 0o755);
sign(to);
console.log(`Sidecar: ${path.relative(desktop, to)}`);
