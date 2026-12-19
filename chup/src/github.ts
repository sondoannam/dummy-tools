import type { CodeLang } from "@snap/highlight";

/**
 * A file in a public GitHub repository, from a link to it. The branch and the path stay
 * together in `rest`, because a branch name can hold slashes and only GitHub can tell where
 * it ends; raw.githubusercontent.com takes them the same way.
 */
export interface GithubFile {
  owner: string;
  repo: string;
  rest: string;
  /** First and last line to keep, counted from 1. */
  lines: [number, number] | null;
}

const SEGMENT = /^[A-Za-z0-9_.-]+$/;

/**
 * Reads a link to a file on GitHub. Takes the page link, with or without https:// and with a
 * #L10-L20 range, a raw.githubusercontent.com link, or this site's own path, where the
 * GitHub address follows the domain, like /owner/repo/blob/main/src/app.ts.
 */
export function parseGithubLink(input: string): GithubFile | null {
  let text = input.trim();
  if (!text || /\s/.test(text)) return null;
  let hash = "";
  const at = text.indexOf("#");
  if (at >= 0) {
    hash = text.slice(at);
    text = text.slice(0, at);
  }
  text = text.replace(/\?.*$/, "").replace(/^https?:\/\//i, "");

  let raw = false;
  if (/^(www\.)?github\.com\//i.test(text)) text = text.replace(/^(www\.)?github\.com/i, "");
  else if (/^raw\.githubusercontent\.com\//i.test(text)) {
    text = text.replace(/^raw\.githubusercontent\.com/i, "");
    raw = true;
  } else if (!text.startsWith("/")) return null;

  // This site's own path can carry the domain too: /github.com/owner/repo/...
  text = text.replace(/^\/(www\.)?github\.com(?=\/)/i, "");
  const parts = text.split("/").filter(Boolean).map(safeDecode);
  // Checked after decoding, so %2F or %2e%2e cannot smuggle in a path step that the browser
  // would resolve to another repository than the one shown as the source.
  if (parts.some((p) => p === null || p === "." || p === ".." || /[/\\]/.test(p))) return null;
  const segs = parts as string[];

  const [owner, repo] = segs;
  if (!owner || !repo || !SEGMENT.test(owner) || !SEGMENT.test(repo)) return null;
  let restParts: string[];
  if (raw) {
    restParts = segs.slice(2);
  } else {
    if (segs[2] !== "blob" && segs[2] !== "raw") return null;
    restParts = segs.slice(3);
  }
  // A branch and at least a file name.
  if (restParts.length < 2) return null;
  return { owner, repo, rest: restParts.join("/"), lines: linesFromHash(hash) };
}

function safeDecode(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
}

/** "#L12" or "#L12-L30", as GitHub writes a selected range. */
export function linesFromHash(hash: string): [number, number] | null {
  const m = /^#L(\d+)(?:C\d+)?(?:-L(\d+)(?:C\d+)?)?$/i.exec(hash.trim());
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  if (a < 1 || b < 1) return null;
  return a <= b ? [a, b] : [b, a];
}

export function fileName(file: GithubFile): string {
  return file.rest.split("/").at(-1) ?? file.rest;
}

export function rawUrl(file: GithubFile): string {
  const rest = file.rest.split("/").map(encodeURIComponent).join("/");
  return `https://raw.githubusercontent.com/${file.owner}/${file.repo}/${rest}`;
}

export function pageUrl(file: GithubFile): string {
  const rest = file.rest.split("/").map(encodeURIComponent).join("/");
  const range = file.lines
    ? file.lines[0] === file.lines[1]
      ? `#L${file.lines[0]}`
      : `#L${file.lines[0]}-L${file.lines[1]}`
    : "";
  return `https://github.com/${file.owner}/${file.repo}/blob/${rest}${range}`;
}

const BY_EXTENSION: Record<string, CodeLang> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  jsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  jsonc: "json",
  rs: "rust",
  py: "python",
  go: "go",
  sh: "shellscript",
  bash: "shellscript",
  zsh: "shellscript",
  css: "css",
  html: "html",
  htm: "html",
  sql: "sql",
  yml: "yaml",
  yaml: "yaml",
  md: "markdown",
  diff: "diff",
  patch: "diff",
  txt: "text",
};

/** The language a file name says, or null to let the text decide. */
export function langFromName(name: string): CodeLang | null {
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  const ext = name.slice(dot + 1).toLowerCase();
  return Object.hasOwn(BY_EXTENSION, ext) ? BY_EXTENSION[ext] : null;
}

/** Files bigger than this are refused: nobody posts a picture of 4,000 lines. */
export const MAX_BYTES = 256 * 1024;
/** Without a range, a long file is cut to its first lines. */
export const MAX_LINES = 120;

export interface Fetched {
  code: string;
  name: string;
  lang: CodeLang | null;
  /** Lines left out at the end, when the file was cut. */
  cut: number;
}

export class GithubError extends Error {}

/** Fetches the file from raw.githubusercontent.com and keeps the asked-for lines. */
export async function fetchGithubFile(
  file: GithubFile,
  get: typeof fetch = fetch,
): Promise<Fetched> {
  let res: Response;
  try {
    res = await get(rawUrl(file));
  } catch {
    throw new GithubError("Could not reach GitHub. Check your connection and try again.");
  }
  if (res.status === 404)
    throw new GithubError(
      "GitHub has no such file, or the repository is private. Chụp can only read public repositories.",
    );
  if (!res.ok) throw new GithubError(`GitHub answered ${res.status}. Try again in a moment.`);
  const size = Number(res.headers.get("content-length") ?? 0);
  if (size > MAX_BYTES) throw tooBig();
  const text = await readCapped(res, MAX_BYTES);
  if (text.includes("\u0000")) throw new GithubError("That file is not text.");

  const all = text.replace(/\r\n?/g, "\n").split("\n");
  if (all.at(-1) === "") all.pop();
  let lines = all;
  let cut = 0;
  if (file.lines) {
    const [a, b] = file.lines;
    if (a > all.length)
      throw new GithubError(`The file has ${all.length} lines, so line ${a} is past its end.`);
    lines = all.slice(a - 1, b);
  } else if (all.length > MAX_LINES) {
    cut = all.length - MAX_LINES;
    lines = all.slice(0, MAX_LINES);
  }
  const name = fileName(file);
  return { code: lines.join("\n"), name, lang: langFromName(name), cut };
}

function tooBig() {
  return new GithubError(
    "That file is over 256 KB, too big to open. Paste the lines you want instead.",
  );
}

/** Reads the body as text, giving up as soon as it passes `limit` bytes. */
async function readCapped(res: Response, limit: number): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    if (new TextEncoder().encode(text).length > limit) throw tooBig();
    return text;
  }
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw tooBig();
    }
    parts.push(value);
  }
  const all = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return new TextDecoder().decode(all);
}
