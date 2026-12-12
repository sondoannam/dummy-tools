#!/usr/bin/env node
// Packs each binary in release/ into an archive in dist-release/:
// dummie-<os>-<arch>.tar.gz (holding `dummie`) or dummie-windows-<arch>.zip
// (holding `dummie.exe`). Uses the system `tar` and `zip`.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "release");
const outDir = path.join(root, "dist-release");
fs.mkdirSync(outDir, { recursive: true });

const bins = fs.readdirSync(srcDir).filter((f) => /^dummie-[a-z]+-[a-z0-9]+(\.exe)?$/.test(f));
if (bins.length === 0) throw new Error(`No binaries in ${srcDir}`);

for (const file of bins) {
  const isExe = file.endsWith(".exe");
  const name = file.replace(/\.exe$/, "");
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-pack-"));
  const inner = isExe ? "dummie.exe" : "dummie";
  fs.copyFileSync(path.join(srcDir, file), path.join(stage, inner));
  fs.chmodSync(path.join(stage, inner), 0o755);
  const archive = path.join(outDir, `${name}${isExe ? ".zip" : ".tar.gz"}`);
  fs.rmSync(archive, { force: true });
  if (isExe) execFileSync("zip", ["-q", "-9", archive, inner], { cwd: stage, stdio: "inherit" });
  else execFileSync("tar", ["-czf", archive, "-C", stage, inner], { stdio: "inherit" });
  fs.rmSync(stage, { recursive: true, force: true });
  console.log(
    `${path.relative(root, archive)}  ${(fs.statSync(archive).size / 1024 / 1024).toFixed(1)} MB`,
  );
}
