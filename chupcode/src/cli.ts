import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { langFromName } from "@chup/github";
import { SIZES } from "@chup/share";
import { BACKGROUNDS } from "@snap/backgrounds";
import { THEMES } from "@snap/highlight";
import { draw, editLink, type Options, toPng } from "./draw";
import { FRAMES, optionsFrom } from "./options";
import { fromGithub, isGithubLink } from "./source";

declare const CHUPCODE_VERSION: string;

const HELP = `chupcode: pictures of code, drawn like the Chụp website

Usage
  chupcode <file>            draw a file on disk
  chupcode <github link>     draw a file from a public GitHub repository
  chupcode -                 draw code read from standard input
  chupcode list              show the themes, backgrounds, frames and sizes
  chupcode mcp               run as an MCP server over stdio, for AI agents

Options
  -o, --out <file>           where to save it, .png or .svg (default: next to the input)
  -t, --theme <id>           colours for the code (default tokyo-night)
  -b, --background <id>      what sits behind the window (default ridge)
  -f, --frame <id>           mac, windows or none (default mac)
  -s, --size <id>            auto, 1600x900, 1080x1080, 1080x1350 or 1200x630
  -l, --lines <list>         lines to mark, like 3-5,9
      --focus                fade the lines that are not marked
  -n, --numbers              show line numbers
      --title <text>         title bar text (default: the file name)
      --lang <id>            language for colouring (default: from the name, or a guess)
      --font-size <px>       11 to 28 (default 16)
      --width <px>           widest the window gets before lines wrap (default 880)
      --scale <n>            pixel density of the PNG, 1 to 4 (default 2)
      --no-shadow            draw the window without its shadow
      --no-credit            leave out the small Chụp mark
  -h, --help                 show this
  -v, --version              show the version
`;

function fail(message: string): never {
  process.stderr.write(`chupcode: ${message}\n`);
  process.exit(1);
}

async function readStdin(): Promise<string> {
  const parts: Buffer[] = [];
  for await (const chunk of process.stdin) parts.push(chunk as Buffer);
  return Buffer.concat(parts).toString("utf8");
}

function list(): void {
  const rows = (title: string, items: readonly { id: string; title: string }[]) =>
    `${title}\n${items.map((i) => `  ${i.id.padEnd(18)} ${i.title}`).join("\n")}\n`;
  process.stdout.write(
    [
      rows("Themes", THEMES),
      rows("Backgrounds", BACKGROUNDS),
      rows(
        "Frames",
        FRAMES.map((f) => ({ id: f, title: "" })),
      ),
      rows("Sizes", [...SIZES]),
    ].join("\n"),
  );
}

async function main(): Promise<void> {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse();
  } catch (err) {
    fail((err as Error).message);
  }
  const { values: v, positionals } = parsed;
  if (v.help) {
    process.stdout.write(HELP);
    return;
  }
  if (v.version) {
    process.stdout.write(`${CHUPCODE_VERSION}\n`);
    return;
  }
  const [input] = positionals;
  if (!input) {
    process.stdout.write(HELP);
    process.exit(1);
  }
  if (input === "mcp") {
    const { serve } = await import("./mcp");
    await serve();
    return;
  }
  if (input === "list") {
    list();
    return;
  }

  let code: string;
  let name = "";
  const extra: Options = {};
  if (input === "-") {
    code = await readStdin();
  } else if (isGithubLink(input)) {
    const file = await fromGithub(input);
    code = file.code;
    name = file.name;
    if (file.lang) extra.lang = file.lang as Options["lang"];
    if (file.cut)
      process.stderr.write(`chupcode: drew the first lines; ${file.cut} more left out\n`);
  } else {
    try {
      code = await readFile(input, "utf8");
    } catch {
      fail(`cannot read ${input}`);
    }
    name = path.basename(input);
    const lang = langFromName(name);
    if (lang) extra.lang = lang;
  }
  if (!code.trim()) fail("there is no code to draw");
  if (name) extra.title = name;

  let options: Options;
  try {
    options = optionsFrom({
      language: v.lang,
      theme: v.theme,
      background: v.background,
      frame: v.frame,
      size: v.size,
      title: v.title,
      lines: v.lines,
      focus: v.focus,
      lineNumbers: v.numbers,
      fontSize: num(v["font-size"], "--font-size"),
      width: num(v.width, "--width"),
      shadow: v["no-shadow"] ? false : undefined,
      credit: v["no-credit"] ? false : undefined,
    });
  } catch (err) {
    fail((err as Error).message);
  }

  const picture = await draw(code, { ...extra, ...options });
  const base = name ? name.replace(/\.[^.]+$/, "") : "code";
  const out = path.resolve(v.out ?? `${base}.png`);
  const ext = path.extname(out).toLowerCase();
  if (ext === ".svg") {
    await writeFile(out, picture.svg);
    process.stdout.write(`${out}\n`);
  } else if (ext === ".png") {
    const scale = num(v.scale, "--scale") ?? 2;
    if (scale < 1 || scale > 4) fail("--scale takes 1 to 4");
    const { png } = toPng(picture, scale);
    await writeFile(out, png);
    process.stdout.write(`${out}\n`);
  } else {
    fail("--out must end in .png or .svg");
  }
  const link = await editLink(picture.shot);
  if (link) process.stderr.write(`Edit it: ${link}\n`);
}

function num(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) fail(`${flag} takes a number`);
  return n;
}

function parse() {
  return parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string", short: "o" },
      theme: { type: "string", short: "t" },
      background: { type: "string", short: "b" },
      frame: { type: "string", short: "f" },
      size: { type: "string", short: "s" },
      lines: { type: "string", short: "l" },
      focus: { type: "boolean" },
      numbers: { type: "boolean", short: "n" },
      title: { type: "string" },
      lang: { type: "string" },
      "font-size": { type: "string" },
      width: { type: "string" },
      scale: { type: "string" },
      "no-shadow": { type: "boolean" },
      "no-credit": { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
}

main().catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)));
