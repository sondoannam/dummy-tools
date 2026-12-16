#!/usr/bin/env node
// Writes latest.json, the file the app's updater reads, from the bundles of one
// release and their .sig files (made when TAURI_SIGNING_PRIVATE_KEY is set).
//
//   node scripts/updater-manifest.mjs <dir> --version 0.2.0 --tag desktop-v0.2.0 \
//     [--repo owner/name] [--notes-file notes.md] [--out latest.json]
//
// The app looks for latest.json on the `desktop-latest` release; each entry points
// at the bundle on the versioned release. The updater rejects the whole file when
// any entry is broken, so every platform must have its bundle and signature.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Updater platform keys for each kind of bundle. The macOS bundle is universal, so
 * it serves both Mac keys; the plain Windows and Linux keys take the installer the
 * updater uses by default there (NSIS, AppImage).
 */
export const KINDS = [
  { suffix: ".app.tar.gz", platforms: ["darwin-x86_64", "darwin-aarch64"] },
  { suffix: "-setup.exe", platforms: ["windows-x86_64", "windows-x86_64-nsis"] },
  { suffix: ".msi", platforms: ["windows-x86_64-msi"] },
  { suffix: ".AppImage", platforms: ["linux-x86_64", "linux-x86_64-appimage"] },
  { suffix: ".deb", platforms: ["linux-x86_64-deb"] },
];

/** The platforms a release must cover. */
export const REQUIRED = ["darwin-x86_64", "darwin-aarch64", "windows-x86_64", "linux-x86_64"];

/**
 * @param {{
 *   version: string,
 *   tag: string,
 *   repo: string,
 *   notes?: string,
 *   pubDate?: string,
 *   files: { name: string, signature: string }[],
 * }} input
 */
export function buildManifest({ version, tag, repo, notes = "", pubDate, files }) {
  if (!/^\d+\.\d+\.\d+([-+].+)?$/.test(version)) {
    throw new Error(`"${version}" is not a version like 1.2.3`);
  }
  if (tag !== `desktop-v${version}`) {
    throw new Error(`Tag ${tag} does not match version ${version}`);
  }
  /** @type {Record<string, { url: string, signature: string }>} */
  const platforms = {};
  for (const kind of KINDS) {
    const matches = files.filter((f) => f.name.endsWith(kind.suffix));
    if (matches.length > 1) {
      throw new Error(
        `More than one ${kind.suffix} bundle: ${matches.map((f) => f.name).join(", ")}`,
      );
    }
    const [file] = matches;
    if (!file) continue;
    if (!file.signature.trim()) throw new Error(`${file.name} has an empty signature`);
    const url = `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(file.name)}`;
    for (const key of kind.platforms) platforms[key] = { url, signature: file.signature.trim() };
  }
  const missing = REQUIRED.filter((key) => !platforms[key]);
  if (missing.length > 0) throw new Error(`No signed bundle for ${missing.join(", ")}`);
  return {
    version,
    notes: notes.trim(),
    pub_date: pubDate ?? new Date().toISOString(),
    platforms,
  };
}

/** The bundles in a folder that have a .sig beside them. */
export function readBundles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => KINDS.some((k) => name.endsWith(k.suffix)))
    .filter((name) => fs.existsSync(path.join(dir, `${name}.sig`)))
    .sort()
    .map((name) => ({
      name,
      signature: fs.readFileSync(path.join(dir, `${name}.sig`), "utf8"),
    }));
}

function option(args, name, fallback) {
  const i = args.indexOf(`--${name}`);
  if (i === -1) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing --${name}`);
  }
  return args[i + 1];
}

function main(args) {
  const dir = path.resolve(args[0] ?? "");
  if (!args[0] || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error("Usage: updater-manifest.mjs <dir> --version X --tag desktop-vX");
  }
  const notesFile = option(args, "notes-file", "");
  const manifest = buildManifest({
    version: option(args, "version"),
    tag: option(args, "tag"),
    repo: option(args, "repo", "sondoannam/dummy-tools"),
    notes: notesFile ? fs.readFileSync(notesFile, "utf8") : "",
    files: readBundles(dir),
  });
  const out = path.resolve(option(args, "out", path.join(dir, "latest.json")));
  fs.writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(
    `${path.relative(process.cwd(), out)}: ${Object.keys(manifest.platforms).join(", ")}`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
