import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { creditFor } from "@chup/brand";
import { langOf, lookOf } from "@chup/look";
import { clean, encodeShot, MAX_LINK, type Shot, unshareable } from "@chup/share";
import { Resvg } from "@resvg/resvg-js";
import { highlight } from "@snap/highlight";
import { renderSnap } from "@snap/render";
import { tidy } from "@snap/text";

/**
 * The font files carry the family name their source gave them, which differs from the one
 * the browser uses, so the picture names it as well.
 */
const FAMILY = "Atkinson Hyperlegible Mono ExtraLight";
/** Every glyph in the mono font is this wide, as a share of the font size. */
const ADVANCE = 0.632;
/** The most pixels on one side of a PNG, so a long file cannot ask for a huge image. */
export const MAX_SIDE = 16_000;

export type Options = Partial<Omit<Shot, "code">>;

export interface Picture {
  shot: Shot;
  svg: string;
  width: number;
  height: number;
}

let fontFiles: string[] | null = null;

/** The TTF files shipped next to the bundle, or none when run from the sources. */
function fonts(): string[] {
  if (fontFiles) return fontFiles;
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fonts");
  try {
    fontFiles = readdirSync(dir)
      .filter((f) => f.endsWith(".ttf"))
      .map((f) => path.join(dir, f));
  } catch {
    fontFiles = [];
  }
  return fontFiles;
}

/** Letters the mono font lacks that take about a full em, such as Chinese or Japanese. */
const WIDE =
  /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]|[\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;
const MARK = /\p{M}/u;

/** Width of a line in the mono font. Wide letters come from another font; marks take no room. */
export function measurer(fontSize: number): (text: string) => number {
  return (text) => {
    let em = 0;
    for (const ch of text) em += MARK.test(ch) ? 0 : WIDE.test(ch) ? 1 : ADVANCE;
    return em * fontSize;
  };
}

/**
 * Cuts text where it moves between wide letters and the rest. The PNG renderer picks one font
 * for each piece, so the code around a Chinese word stays in the mono font.
 */
export function pieces(text: string): string[] {
  const out: string[] = [];
  let run = "";
  let wide: boolean | null = null;
  for (const ch of text) {
    const w: boolean = MARK.test(ch) && wide !== null ? wide : WIDE.test(ch);
    if (wide !== null && w !== wide) {
      out.push(run);
      run = "";
    }
    run += ch;
    wide = w;
  }
  if (run) out.push(run);
  return out;
}

/** Builds the picture as SVG, with the same defaults and limits as the website. */
export async function draw(code: string, options: Options = {}): Promise<Picture> {
  const shot = clean({ ...options, code: tidy(code) });
  const hl = await highlight(shot.code || " ", langOf(shot), shot.theme);
  const r = renderSnap(hl, lookOf(shot), measurer(shot.fontSize), {
    uid: "chup",
    fontFamily: FAMILY,
    pieces,
    credit: shot.credit ? creditFor(shot.background) : null,
  });
  return { shot, svg: r.svg, width: r.width, height: r.height };
}

/** Draws the SVG as a PNG at `scale`, lowered if needed to keep each side under MAX_SIDE. */
export function toPng(picture: Picture, scale = 2): { png: Buffer; scale: number } {
  const fit = Math.min(scale, MAX_SIDE / picture.width, MAX_SIDE / picture.height);
  const resvg = new Resvg(picture.svg, {
    fitTo: { mode: "zoom", value: fit },
    font: {
      fontFiles: fonts(),
      loadSystemFonts: true,
      defaultFontFamily: FAMILY,
      monospaceFamily: FAMILY,
    },
  });
  return { png: resvg.render().asPng(), scale: fit };
}

/** A link that opens the picture in the Chụp editor, when the site's address is known. */
export async function editLink(
  shot: Shot,
  site = process.env.CHUP_SITE ?? "",
): Promise<string | null> {
  if (!site || unshareable(shot)) return null;
  const url = `${site.replace(/\/+$/, "")}/editor${await encodeShot(shot)}`;
  return url.length > MAX_LINK ? null : url;
}
