import { SIZES } from "@chup/share";
import { BACKGROUNDS } from "@snap/backgrounds";
import { LANGS, THEMES } from "@snap/highlight";
import type { Options } from "./draw";

export const THEME_IDS = THEMES.map((t) => t.id);
export const BACKGROUND_IDS = BACKGROUNDS.map((b) => b.id);
export const LANG_IDS = LANGS.map((l) => l.id);
export const SIZE_IDS = SIZES.map((s) => s.id);
export const FRAMES = ["mac", "windows", "none"] as const;

/**
 * Line numbers from "3-5,9" or a list of numbers. Throws on anything else, so a typo is
 * reported instead of marking the wrong lines.
 */
export function parseLines(input: string | readonly number[] | undefined): number[] {
  if (input === undefined) return [];
  if (typeof input !== "string") {
    for (const n of input)
      if (!Number.isInteger(n) || n < 1) throw new Error(`Not a line number: ${n}`);
    return [...input];
  }
  const out: number[] = [];
  for (const part of input
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)) {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
    if (!m) throw new Error(`Not a line or a range of lines: "${part}"`);
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < a) throw new Error(`Not a range of lines: "${part}"`);
    if (b - a > 5000) throw new Error(`Too many lines in "${part}"`);
    for (let n = a; n <= b; n++) out.push(n);
  }
  return out;
}

/** The style options that the CLI and the MCP tools share, by their outside names. */
export interface Style {
  language?: string;
  theme?: string;
  background?: string;
  frame?: string;
  size?: string;
  title?: string;
  lines?: string | readonly number[];
  focus?: boolean;
  lineNumbers?: boolean;
  fontSize?: number;
  padding?: number;
  width?: number;
  shadow?: boolean;
  credit?: boolean;
}

export function optionsFrom(style: Style): Options {
  const out: Options = {};
  const check = (name: string, value: string | undefined, list: readonly string[]) => {
    if (value !== undefined && !list.includes(value))
      throw new Error(`Unknown ${name} "${value}". Run \`chupcode list\` to see them all.`);
  };
  check("language", style.language, LANG_IDS);
  check("theme", style.theme, THEME_IDS);
  check("background", style.background, BACKGROUND_IDS);
  check("frame", style.frame, FRAMES);
  check("size", style.size, SIZE_IDS);
  const set = <K extends keyof Options>(key: K, value: Options[K] | undefined) => {
    if (value !== undefined) out[key] = value;
  };
  set("lang", style.language as Options["lang"]);
  set("theme", style.theme as Options["theme"]);
  set("background", style.background);
  set("frame", style.frame as Options["frame"]);
  set("size", style.size as Options["size"]);
  set("title", style.title);
  set("lineNumbers", style.lineNumbers);
  set("fontSize", style.fontSize);
  set("padding", style.padding);
  set("width", style.width);
  set("shadow", style.shadow);
  set("credit", style.credit);
  if (style.lines !== undefined) out.marks = parseLines(style.lines);
  if (style.focus) out.markStyle = "focus";
  return out;
}
