import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { clipboardCommands, copyToClipboard } from "../src/clipboard";
import { loadConfig } from "../src/config";
import { buildTree, formatTree, renderTree } from "../src/strucview";
import { makeTree } from "./helpers";

const body = (lines: string[]) => lines.slice(1).join("\n");

function withFiles(files: Record<string, string>, dirs: string[] = []): string {
  const root = makeTree(dirs);
  for (const [p, content] of Object.entries(files)) {
    const full = path.join(root, p);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

describe("strucview --gitignore", () => {
  it("hides ignored files, nested rules and .git, and allows re-including", async () => {
    const root = withFiles(
      {
        ".gitignore": "logs/\n*.log\n",
        "a.log": "",
        "logs/l.txt": "",
        "src/.gitignore": "*.tmp\n!keep.tmp\n",
        "src/a.ts": "",
        "src/b.tmp": "",
        "src/keep.tmp": "",
        "src/deep/c.log": "",
      },
      [".git/objects/"],
    );
    const lines = await renderTree({
      dirPath: root,
      maxDepth: Number.POSITIVE_INFINITY,
      interactive: false,
      gitignore: true,
    });
    expect(body(lines)).toBe(
      [
        "├── src",
        "│   ├── deep",
        "│   ├── .gitignore",
        "│   ├── a.ts",
        "│   └── keep.tmp",
        "└── .gitignore",
      ].join("\n"),
    );
  });

  it("shows everything without the flag", async () => {
    const root = withFiles({ ".gitignore": "*.log\n", "a.log": "" });
    const lines = await renderTree({ dirPath: root, maxDepth: 3, interactive: false });
    expect(lines).toContain("└── a.log");
  });

  it("does not ask about a default directory that .gitignore already hides", async () => {
    const root = withFiles({ ".gitignore": "node_modules\n", "node_modules/x/i.js": "" });
    let asked = 0;
    await buildTree({
      dirPath: root,
      maxDepth: 5,
      interactive: true,
      gitignore: true,
      prompt: async () => {
        asked++;
        return false;
      },
    });
    expect(asked).toBe(0);
  });
});

describe("strucview output formats", () => {
  it("lists directories only", async () => {
    const root = withFiles({ "a.txt": "", "src/b.ts": "", "src/lib/c.ts": "" });
    const lines = await renderTree({
      dirPath: root,
      maxDepth: 5,
      interactive: false,
      dirsOnly: true,
    });
    expect(body(lines)).toBe(["└── src", "    └── lib"].join("\n"));
  });

  it("wraps the tree in a code fence for markdown", async () => {
    const root = withFiles({ "a.txt": "" });
    const tree = await buildTree({ dirPath: root, maxDepth: 2, interactive: false });
    expect(formatTree(tree, "md")).toBe(
      ["```text", path.basename(root), "└── a.txt", "```"].join("\n"),
    );
  });

  it("prints nested JSON with truncated folders marked", async () => {
    const root = withFiles({ "a/b/c.txt": "", "x.txt": "" });
    const tree = await buildTree({ dirPath: root, maxDepth: 1, interactive: false });
    expect(JSON.parse(formatTree(tree, "json"))).toEqual({
      name: path.basename(root),
      type: "dir",
      children: [
        { name: "a", type: "dir", truncated: true },
        { name: "x.txt", type: "file" },
      ],
    });
  });
});

describe("config file", () => {
  const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "dummie-config-"));

  it("treats a missing file as empty", () => {
    expect(loadConfig(path.join(tmp(), "none.json"))).toEqual({});
  });

  it("reads valid settings", () => {
    const file = path.join(tmp(), "c.json");
    const config = { strucview: { level: 2, skip: ["coverage"], format: "md" } };
    fs.writeFileSync(file, JSON.stringify(config));
    expect(loadConfig(file)).toEqual(config);
  });

  it("names every problem", () => {
    const file = path.join(tmp(), "c.json");
    fs.writeFileSync(
      file,
      JSON.stringify({ strucview: { gitignore: "yes", format: "xml" }, claude: { storeDir: 1 } }),
    );
    expect(() => loadConfig(file)).toThrow(/gitignore.*format.*storeDir/);
    fs.writeFileSync(file, "{ nope");
    expect(() => loadConfig(file)).toThrow(/not valid JSON/);
  });
});

describe("clipboard", () => {
  it("picks a program per platform", () => {
    expect(clipboardCommands("darwin")[0].command).toBe("pbcopy");
    expect(clipboardCommands("win32")[0]).toMatchObject({ command: "clip", encoding: "utf16le" });
    expect(clipboardCommands("linux", { WAYLAND_DISPLAY: "w" })[0].command).toBe("wl-copy");
    expect(clipboardCommands("linux", {}).map((c) => c.command)).toEqual(["xclip", "xsel"]);
  });

  it("falls through to the next program and sends the text", () => {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "dummie-clip-")), "clip.txt");
    const writer = `require("fs").writeFileSync(${JSON.stringify(out)}, require("fs").readFileSync(0))`;
    const used = copyToClipboard("├── a", [
      { command: "dummie-no-such-program", args: [], encoding: "utf8" },
      { command: process.execPath, args: ["-e", writer], encoding: "utf8" },
    ]);
    expect(used).toBe(process.execPath);
    expect(fs.readFileSync(out, "utf8")).toBe("├── a");
  });

  it("sends UTF-16 with a byte order mark to clip.exe", () => {
    const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "dummie-clip-")), "clip.bin");
    const writer = `require("fs").writeFileSync(${JSON.stringify(out)}, require("fs").readFileSync(0))`;
    copyToClipboard("├", [
      { command: process.execPath, args: ["-e", writer], encoding: "utf16le" },
    ]);
    expect(fs.readFileSync(out)).toEqual(Buffer.from("﻿├", "utf16le"));
  });

  it("explains when nothing works", () => {
    expect(() =>
      copyToClipboard("x", [{ command: "dummie-no-such-program", args: [], encoding: "utf8" }]),
    ).toThrow(/No clipboard program worked/);
  });
});
