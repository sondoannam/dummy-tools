import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";
import type { Ignore } from "ignore";
import type { PrintTreeOptions, TreeFormat, TreeNode } from "./types";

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

/** One directory's .gitignore rules, with the directory they apply from. */
interface IgnoreRules {
  base: string;
  rules: Ignore;
}

/**
 * Follows .gitignore files down the tree, like git: rules apply from the
 * directory of their file, and deeper files can re-include with "!".
 */
class GitignoreStack {
  private constructor(
    private readonly rootPath: string,
    private readonly layers: IgnoreRules[],
    private readonly create: () => Ignore,
  ) {}

  static async start(rootPath: string, enabled: boolean): Promise<GitignoreStack | undefined> {
    if (!enabled) return undefined;
    const { default: ignore } = await import("ignore");
    return new GitignoreStack(rootPath, [], () => ignore()).enter(rootPath);
  }

  /** The stack for a directory: adds its .gitignore when it has one. */
  enter(dirPath: string): GitignoreStack {
    let text: string;
    try {
      text = fs.readFileSync(path.join(dirPath, ".gitignore"), "utf8");
    } catch {
      return this;
    }
    const layer = { base: toRelative(this.rootPath, dirPath), rules: this.create().add(text) };
    return new GitignoreStack(this.rootPath, [...this.layers, layer], this.create);
  }

  ignores(relPath: string, isDir: boolean): boolean {
    if (relPath === ".git" || relPath.endsWith("/.git")) return true;
    let ignored = false;
    for (const { base, rules } of this.layers) {
      const local = base ? relPath.slice(base.length + 1) : relPath;
      const result = rules.test(isDir ? `${local}/` : local);
      if (result.ignored) ignored = true;
      else if (result.unignored) ignored = false;
    }
    return ignored;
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
  gitignore: GitignoreStack | undefined,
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

  async function scan(dirPath: string, depth: number, rules?: GitignoreStack): Promise<void> {
    if (depth >= maxDepth) return;
    for (const dirent of await readEntries(dirPath)) {
      if (!dirent.isDirectory()) continue; // symlinks are never followed
      const fullPath = path.join(dirPath, dirent.name);
      const relPath = toRelative(rootPath, fullPath);
      if (isSkipped(skip, dirent.name, relPath)) continue;
      // Directories that .gitignore already hides are not worth a question
      if (rules?.ignores(relPath, true)) continue;

      if (DEFAULT_SKIP_DIRS.has(dirent.name) && !answered.has(dirent.name)) {
        answered.add(dirent.name);
        if (await prompt(dirent.name)) {
          skip.add(dirent.name);
          continue;
        }
      }
      await scan(fullPath, depth + 1, rules?.enter(fullPath));
    }
  }

  await scan(rootPath, 0, gitignore);
  return skip;
}

interface WalkOptions {
  rootPath: string;
  maxDepth: number;
  skip: Set<string>;
  dirsOnly: boolean;
}

async function walk(
  opts: WalkOptions,
  dirPath: string,
  depth: number,
  rules: GitignoreStack | undefined,
): Promise<TreeNode[]> {
  if (depth >= opts.maxDepth) return [];

  const entries = (await readEntries(dirPath))
    .filter((d) => {
      const relPath = toRelative(opts.rootPath, path.join(dirPath, d.name));
      if (d.isDirectory() && isSkipped(opts.skip, d.name, relPath)) return false;
      if (opts.dirsOnly && !d.isDirectory()) return false;
      return !rules?.ignores(relPath, d.isDirectory());
    })
    .sort((a, b) => {
      const aDir = a.isDirectory();
      const bDir = b.isDirectory();
      if (aDir !== bDir) return aDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const nodes: TreeNode[] = [];
  for (const dirent of entries) {
    const fullPath = path.join(dirPath, dirent.name);

    if (dirent.isSymbolicLink()) {
      let target = "?";
      try {
        target = await fs.promises.readlink(fullPath);
      } catch {
        // keep "?"
      }
      nodes.push({ name: dirent.name, type: "symlink", target });
    } else if (dirent.isDirectory()) {
      if (depth + 1 === opts.maxDepth) {
        nodes.push({ name: dirent.name, type: "dir", truncated: true });
      } else {
        const children = await walk(opts, fullPath, depth + 1, rules?.enter(fullPath));
        nodes.push({ name: dirent.name, type: "dir", children });
      }
    } else {
      nodes.push({ name: dirent.name, type: "file" });
    }
  }
  return nodes;
}

/**
 * Build the directory tree as nested nodes (no printing).
 * Interactive prompts only happen when stdin and stdout are terminals,
 * unless `interactive` is passed explicitly.
 */
export async function buildTree({
  dirPath,
  maxDepth,
  skipDirs = new Set(),
  interactive = canPrompt(),
  prompt = askOnTerminal,
  gitignore = false,
  dirsOnly = false,
}: PrintTreeOptions): Promise<TreeNode> {
  const stats = await fs.promises.stat(dirPath);
  if (!stats.isDirectory()) {
    throw new Error(`Not a directory: ${dirPath}`);
  }

  const rules = await GitignoreStack.start(dirPath, gitignore);
  const skip = await collectSkips(dirPath, maxDepth, skipDirs, interactive, prompt, rules);
  const children = await walk({ rootPath: dirPath, maxDepth, skip, dirsOnly }, dirPath, 0, rules);
  return { name: path.basename(path.resolve(dirPath)), type: "dir", children };
}

function textLines(node: TreeNode, prefix: string, out: string[]): void {
  const children = node.children ?? [];
  children.forEach((child, i) => {
    const isLast = i === children.length - 1;
    const linePrefix = prefix + (isLast ? "└── " : "├── ");
    const childPrefix = prefix + (isLast ? "    " : "│   ");
    out.push(
      child.type === "symlink"
        ? `${linePrefix}${child.name} -> ${child.target}`
        : `${linePrefix}${child.name}`,
    );
    if (child.truncated) out.push(`${childPrefix}└── [...]`);
    else if (child.children) textLines(child, childPrefix, out);
  });
}

/**
 * Turn a tree into text: "text" draws it, "md" wraps the drawing in a code
 * fence for pasting into a prompt or a README, "json" gives nested objects.
 */
export function formatTree(root: TreeNode, format: TreeFormat = "text"): string {
  if (format === "json") return JSON.stringify(root, null, 2);
  const lines = [root.name];
  textLines(root, "", lines);
  const text = lines.join("\n");
  return format === "md" ? `\`\`\`text\n${text}\n\`\`\`` : text;
}

/**
 * Build the directory tree as an array of lines (no printing).
 */
export async function renderTree(options: PrintTreeOptions): Promise<string[]> {
  return formatTree(await buildTree(options), "text").split("\n");
}

/**
 * Print the directory tree to stdout and return what was printed.
 */
export async function printTree(options: PrintTreeOptions): Promise<string> {
  const output = formatTree(await buildTree(options), options.format);
  process.stdout.write(`${output}\n`);
  return output;
}
