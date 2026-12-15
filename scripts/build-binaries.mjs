#!/usr/bin/env node
// Builds the standalone `dummie` binaries with Bun.
//
//   node scripts/build-binaries.mjs              # this machine only
//   node scripts/build-binaries.mjs linux-x64 windows-x64
//   node scripts/build-binaries.mjs all
//
// Output: release/dummie-<os>-<arch>[.exe]. Needs `bun` on PATH.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "release");

export const TARGETS = [
  "linux-x64",
  "linux-arm64",
  "darwin-x64",
  "darwin-arm64",
  "windows-x64",
  "windows-arm64",
];

function hostTarget() {
  const os = { linux: "linux", darwin: "darwin", win32: "windows" }[process.platform];
  const arch = { x64: "x64", arm64: "arm64" }[process.arch];
  if (!os || !arch) throw new Error(`No binary for ${process.platform}/${process.arch}`);
  return `${os}-${arch}`;
}

const args = process.argv.slice(2);
const targets = args.length === 0 ? [hostTarget()] : args[0] === "all" ? TARGETS : args;
for (const t of targets) {
  if (!TARGETS.includes(t)) throw new Error(`Unknown target "${t}". Known: ${TARGETS.join(", ")}`);
}

const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
fs.mkdirSync(outDir, { recursive: true });

for (const target of targets) {
  const outfile = path.join(
    outDir,
    `dummie-${target}${target.startsWith("windows") ? ".exe" : ""}`,
  );
  console.log(`Building ${path.relative(root, outfile)} (v${version})`);
  execFileSync(
    "bun",
    [
      "build",
      "--compile",
      "--minify",
      `--target=bun-${target}`,
      "--define",
      `__DUMMIE_VERSION__=${JSON.stringify(version)}`,
      "--define",
      "__DUMMIE_STANDALONE__=true",
      "--define",
      'process.env.NODE_ENV="production"',
      path.join(root, "src", "cli.ts"),
      "--outfile",
      outfile,
    ],
    // No shell: on Windows cmd would strip the quotes the --define values need.
    { stdio: "inherit", cwd: root },
  );
  const mb = (fs.statSync(outfile).size / 1024 / 1024).toFixed(1);
  console.log(`  ${mb} MB`);
}
