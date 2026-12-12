import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SKIP_DIRS, parseLevel, renderTree } from "../src/strucview";
import { linkDir, makeTree } from "./helpers";

const body = (lines: string[]) => lines.slice(1).join("\n");

describe("parseLevel", () => {
  it("accepts integers and 'la'", () => {
    expect(parseLevel("0")).toBe(0);
    expect(parseLevel("3")).toBe(3);
    expect(parseLevel("la")).toBe(Number.POSITIVE_INFINITY);
  });

  it("rejects partial numbers and negatives", () => {
    expect(() => parseLevel("2abc")).toThrow();
    expect(() => parseLevel("-1")).toThrow();
    expect(() => parseLevel("")).toThrow();
  });
});

describe("renderTree", () => {
  it("lists directories first, then files, alphabetically", async () => {
    const root = makeTree(["b.txt", "a.txt", "src/index.ts", "docs/"]);
    const lines = await renderTree({ dirPath: root, maxDepth: 5, interactive: false });
    expect(lines[0]).toBe(path.basename(root));
    expect(body(lines)).toBe(
      ["├── docs", "├── src", "│   └── index.ts", "├── a.txt", "└── b.txt"].join("\n"),
    );
  });

  it("shows a [...] placeholder at the depth limit", async () => {
    const root = makeTree(["a/b/c.txt"]);
    const lines = await renderTree({ dirPath: root, maxDepth: 1, interactive: false });
    expect(body(lines)).toBe(["└── a", "    └── [...]"].join("\n"));
  });

  it("skips default directories in non-interactive mode", async () => {
    const root = makeTree(["node_modules/x/", ".next/", "src/a.ts"]);
    const lines = await renderTree({ dirPath: root, maxDepth: 5, interactive: false });
    expect(body(lines)).toBe(["└── src", "    └── a.ts"].join("\n"));
  });

  it("knows .next (not next) as a default", () => {
    expect(DEFAULT_SKIP_DIRS.has(".next")).toBe(true);
    expect(DEFAULT_SKIP_DIRS.has("next")).toBe(false);
  });

  it("skips a nested default directory when the user answers yes", async () => {
    const root = makeTree(["pkg/node_modules/deep/x.js", "pkg/index.js"]);
    const prompt = vi.fn(async () => true);
    const lines = await renderTree({ dirPath: root, maxDepth: 5, interactive: true, prompt });
    expect(prompt).toHaveBeenCalledWith("node_modules");
    expect(body(lines)).toBe(["└── pkg", "    └── index.js"].join("\n"));
  });

  it("asks once per name and keeps the directory on 'no'", async () => {
    const root = makeTree(["a/node_modules/x.js", "b/node_modules/y.js"]);
    const prompt = vi.fn(async () => false);
    const lines = await renderTree({ dirPath: root, maxDepth: 5, interactive: true, prompt });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(lines.filter((l) => l.endsWith("node_modules"))).toHaveLength(2);
  });

  it("skips by name or by relative path with forward slashes", async () => {
    const root = makeTree(["coverage/", "apps/web/out/", "apps/api/out/x.js"]);
    const lines = await renderTree({
      dirPath: root,
      maxDepth: 5,
      interactive: false,
      skipDirs: ["coverage", "apps/web/out"],
    });
    const text = body(lines);
    expect(text).not.toContain("coverage");
    expect(text).toContain("x.js");
    expect(lines.filter((l) => l.endsWith("out"))).toHaveLength(1);
  });

  it("does not follow directory symlinks", async () => {
    const root = makeTree(["real/file.txt"]);
    linkDir(path.join(root, "real"), path.join(root, "loop"));
    const lines = await renderTree({
      dirPath: root,
      maxDepth: Number.POSITIVE_INFINITY,
      interactive: false,
    });
    const linkLine = lines.find((l) => l.includes("loop"));
    expect(linkLine).toMatch(/loop -> /);
    expect(lines.filter((l) => l.includes("file.txt"))).toHaveLength(1);
  });

  it("rejects a path that is not a directory", async () => {
    const root = makeTree(["f.txt"]);
    await expect(
      renderTree({ dirPath: path.join(root, "f.txt"), maxDepth: 1, interactive: false }),
    ).rejects.toThrow(/Not a directory/);
  });
});
