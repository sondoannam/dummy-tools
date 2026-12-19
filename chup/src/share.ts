import { BACKGROUNDS } from "@snap/backgrounds";
import { LANGS, type LangId, THEMES, type ThemeId } from "@snap/highlight";
import type { Frame } from "@snap/render";

/**
 * Everything a picture is made from. A share link carries all of it in the part after #, so
 * the code never reaches a server: the browser that opens the link draws it again.
 */
export interface Shot {
  code: string;
  lang: LangId;
  theme: ThemeId;
  background: string;
  frame: Frame;
  padding: number;
  fontSize: number;
  lineNumbers: boolean;
  title: string;
  shadow: boolean;
  /** A fixed size id from SIZES, or "auto" to fit the code. */
  size: string;
  credit: boolean;
  /** Source lines called out in the picture, and how. */
  marks: number[];
  markStyle: "highlight" | "focus";
  /** Widest the window may get when the picture fits the code; longer lines wrap. */
  width: number;
}

export const SIZES = [
  { id: "auto", title: "Fit the code", size: null },
  { id: "1600x900", title: "16:9 slide", size: { w: 1600, h: 900 } },
  { id: "1080x1080", title: "Square post", size: { w: 1080, h: 1080 } },
  { id: "1080x1350", title: "Portrait post", size: { w: 1080, h: 1350 } },
  { id: "1200x630", title: "Link card", size: { w: 1200, h: 630 } },
] as const;

export const FIRST: Shot = {
  code: "",
  lang: "auto",
  theme: "tokyo-night",
  background: "ridge",
  frame: "mac",
  padding: 64,
  fontSize: 16,
  lineNumbers: false,
  title: "",
  shadow: true,
  size: "auto",
  credit: true,
  marks: [],
  markStyle: "highlight",
  width: 880,
};

const PREFIX = "s=";
/** Links longer than this get too long for most chat apps; the page says so instead. */
export const MAX_LINK = 16_000;

export async function encodeShot(shot: Shot): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(shot));
  const packed = await pipe(json, new CompressionStream("deflate-raw"));
  return `#${PREFIX}${toBase64Url(packed)}`;
}

/** Reads a share link's #s=… part. Anything missing or odd falls back to the defaults. */
export async function decodeShot(hash: string): Promise<Shot | null> {
  const body = hash.replace(/^#/, "");
  if (!body.startsWith(PREFIX)) return null;
  try {
    const bytes = fromBase64Url(body.slice(PREFIX.length));
    const json = await pipe(bytes, new DecompressionStream("deflate-raw"));
    return clean(JSON.parse(new TextDecoder().decode(json)));
  } catch {
    return null;
  }
}

/** Keeps only known values, so a hand-edited link cannot put anything odd into the picture. */
export function clean(input: unknown): Shot {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const pick = <T>(v: unknown, ok: (v: unknown) => v is T, d: T): T => (ok(v) ? v : d);
  const isStr = (v: unknown): v is string => typeof v === "string";
  const isBool = (v: unknown): v is boolean => typeof v === "boolean";
  const num = (v: unknown, lo: number, hi: number, d: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;
  const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T =>
    list.includes(v as T) ? (v as T) : d;

  return {
    code: pick(o.code, isStr, FIRST.code).slice(0, 200_000),
    lang: oneOf(
      o.lang,
      LANGS.map((l) => l.id),
      FIRST.lang,
    ),
    theme: oneOf(
      o.theme,
      THEMES.map((t) => t.id),
      FIRST.theme,
    ),
    background: oneOf(
      o.background,
      BACKGROUNDS.map((b) => b.id),
      FIRST.background,
    ),
    frame: oneOf(o.frame, ["mac", "windows", "none"] as const, FIRST.frame),
    padding: num(o.padding, 0, 160, FIRST.padding),
    fontSize: num(o.fontSize, 11, 28, FIRST.fontSize),
    lineNumbers: pick(o.lineNumbers, isBool, FIRST.lineNumbers),
    title: pick(o.title, isStr, FIRST.title).slice(0, 120),
    shadow: pick(o.shadow, isBool, FIRST.shadow),
    size: oneOf(
      o.size,
      SIZES.map((s) => s.id),
      FIRST.size,
    ),
    credit: pick(o.credit, isBool, FIRST.credit),
    marks: Array.isArray(o.marks)
      ? [
          ...new Set(
            o.marks.filter(
              (n): n is number =>
                Number.isInteger(n) && (n as number) > 0 && (n as number) < 100_000,
            ),
          ),
        ]
          .sort((a, b) => a - b)
          .slice(0, 2000)
      : FIRST.marks,
    markStyle: oneOf(o.markStyle, ["highlight", "focus"] as const, FIRST.markStyle),
    width: num(o.width, 400, 1600, FIRST.width),
  };
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
