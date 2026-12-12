import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";
import type { PrintTreeOptions } from "./types";

/**
 * Directory names that are skipped by default (non-interactive mode)
 * or offered for skipping (interactive mode).
 */
export const DEFAULT_SKIP_DIRS: ReadonlySet<string> = new Set([
  "node_modules",
  ".next",
  "dist",
  "build",
  ".git",
  ".github",
]);

/**
 * Ask the user on the terminal whether a directory name should be skipped.
 */
function askOnTerminal(dirName: string): Promise<boolean> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise<boolean>((resolve) => {
    // If stdin closes before an answer arrives, fall back to "skip".
    let answered = false;
    rl.on("close", () => {
      if (!answered) resolve(true);
    });
    rl.question(`Skip directory "${dirName}"? (y/n): `, (answer) => {
      answered = true;
      rl.close();
      resolve(answer.trim().toLowerCase().startsWith("y"));
    });
  });
}

/**
 * Parse the --level option: a non-negative integer, or "la" for all levels.
 * Throws on anything else (e.g. "2abc", "-1").
 */
export function parseLevel(input: string): number {
  if (input === "la") return Number.POSITIVE_INFINITY;
  if (!/^\d+$/.test(input)) {
    throw new Error("Level must be a non-negative integer or 'la'");
  }
  return Number.parseInt(input, 10);
}

/**
 * True when a person can answer prompts: both stdin and stdout are terminals.
 * When output is piped or redirected, prompts would end up in the output.
 */
export function canPrompt(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

/**
 * Bring a user-given skip entry to the form `toRelative()` produces:
 * forward slashes, no leading "./", no trailing "/". Bare names stay bare.
 */
export function normalizeSkipEntry(entry: string): string {
  return entry
    .replace(/\\/g, "/")
    .replace(/^(\.\/)+/, "")
    .replace(/\/+$/, "");
}

/** Relative path from the root, always with forward slashes. */
function toRelative(rootPath: string, fullPath: string): string {
  return path.relative(rootPath, fullPath).split(path.sep).join("/");
}

function isSkipped(skip: Set<string>, name: string, relPath: string): boolean {
  return skip.has(name) || skip.has(relPath);
}

async function readEntries(dirPath: string): Promise<fs.Dirent[]> {
  try {
    return await fs.promises.readdir(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
}

/**
 * Work out the final set of skipped names/paths.
 * - non-interactive: user skips + all default skip names
 * - interactive: user skips + every default name the user answers "y" for
 *   (asked once per name, and applied to that name everywhere in the tree)
 */
async function collectSkips(
  rootPath: string,
  maxDepth: number,
  initial: Iterable<string>,
  interactive: boolean,
  prompt: (dirName: string) => Promise<boolean>,
): Promise<Set<string>> {
  const skip = new Set<string>();
  for (const entry of initial) {
    const normalized = normalizeSkipEntry(entry);
    if (normalized) skip.add(normalized);
  }

  if (!interactive) {
    for (const name of DEFAULT_SKIP_DIRS) skip.add(name);
    return skip;
  }

  const answered = new Set<string>();

  async function scan(dirPath: string, depth: number): Promise<void> {
    if (depth >= maxDepth) return;
    for (const dirent of await readEntries(dirPath)) {
      if (!dirent.isDirectory()) continue; // symlinks are never followed
      const fullPath = path.join(dirPath, dirent.name);
      const relPath = toRelative(rootPath, fullPath);
      if (isSkipped(skip, dirent.name, relPath)) continue;

      if (DEFAULT_SKIP_DIRS.has(dirent.name) && !answered.has(dirent.name)) {
        answered.add(dirent.name);
        if (await prompt(dirent.name)) {
          skip.add(dirent.name);
          continue;
        }
      }
      await scan(fullPath, depth + 1);
    }
  }

  await scan(rootPath, 0);
  return skip;
}

async function renderLevel(
  rootPath: string,
  dirPath: string,
  maxDepth: number,
  skip: Set<string>,
  prefix: string,
  depth: number,
  out: string[],
): Promise<void> {
  if (depth >= maxDepth) return;

  const entries = (await readEntries(dirPath))
    .filter((d) => {
      if (!d.isDirectory()) return true;
      return !isSkipped(skip, d.name, toRelative(rootPath, path.join(dirPath, d.name)));
    })
    .sort((a, b) => {
      const aDir = a.isDirectory();
      const bDir = b.isDirectory();
      if (aDir !== bDir) return aDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  for (let i = 0; i < entries.length; i++) {
    const dirent = entries[i];
    const isLast = i === entries.length - 1;
    const linePrefix = prefix + (isLast ? "└── " : "├── ");
    const childPrefix = prefix + (isLast ? "    " : "│   ");
    const fullPath = path.join(dirPath, dirent.name);

    if (dirent.isSymbolicLink()) {
      let target = "?";
      try {
        target = await fs.promises.readlink(fullPath);
      } catch {
        // keep "?"
      }
      out.push(`${linePrefix}${dirent.name} -> ${target}`);
      continue;
    }

    out.push(`${linePrefix}${dirent.name}`);

    if (dirent.isDirectory()) {
      if (depth + 1 === maxDepth) {
        out.push(`${childPrefix}└── [...]`);
      } else {
        await renderLevel(rootPath, fullPath, maxDepth, skip, childPrefix, depth + 1, out);
      }
    }
  }
}

/**
 * Build the directory tree as an array of lines (no printing).
 * Interactive prompts only happen when stdin and stdout are terminals,
 * unless `interactive` is passed explicitly.
 */
export async function renderTree({
  dirPath,
  maxDepth,
  skipDirs = new Set(),
  interactive = canPrompt(),
  prompt = askOnTerminal,
}: PrintTreeOptions): Promise<string[]> {
  const stats = await fs.promises.stat(dirPath);
  if (!stats.isDirectory()) {
    throw new Error(`Not a directory: ${dirPath}`);
  }

  const skip = await collectSkips(dirPath, maxDepth, skipDirs, interactive, prompt);
  const out = [path.basename(path.resolve(dirPath))];
  await renderLevel(dirPath, dirPath, maxDepth, skip, "", 0, out);
  return out;
}

/**
 * Print the directory tree to stdout.
 */
export async function printTree(options: PrintTreeOptions): Promise<void> {
  const lines = await renderTree(options);
  process.stdout.write(`${lines.join("\n")}\n`);
}
