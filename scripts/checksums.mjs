#!/usr/bin/env node
// Writes SHA256SUMS for every release archive in a folder.
//
//   node scripts/checksums.mjs dist-release

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2] ?? "dist-release");
const files = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".tar.gz") || f.endsWith(".zip"))
  .sort();
if (files.length === 0) {
  console.error(`No archives in ${dir}`);
  process.exit(1);
}
const lines = files.map((f) => {
  const hash = createHash("sha256")
    .update(fs.readFileSync(path.join(dir, f)))
    .digest("hex");
  return `${hash}  ${f}`;
});
fs.writeFileSync(path.join(dir, "SHA256SUMS"), `${lines.join("\n")}\n`);
console.log(lines.join("\n"));
