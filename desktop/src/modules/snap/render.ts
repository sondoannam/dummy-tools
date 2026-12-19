import type { ThemedToken } from "shiki/core";
import { backgroundById } from "./backgrounds";
import type { Highlighted } from "./highlight";
import type { Photo } from "./photo";

/**
 * One picture, built as an SVG string. The preview shows this SVG and the exports are made
 * from it, so what you see is what you save.
 */

export type Frame = "mac" | "windows" | "none";

export interface SnapLook {
  background: string;
  frame: Frame;
  /** Space around the window, in px at 1x. 0 leaves the window alone on the image. */
  padding: number;
  fontSize: number;
  lineNumbers: boolean;
  title: string;
  shadow: boolean;
  /** With the "photo" background: blur in px and how dark to make it, 0 to 1. */
  photoBlur: number;
  photoDim: number;
  /** A fixed picture size in px at 1x. null fits the picture to the code. */
  size: { w: number; h: number } | null;
  /**
   * Source line numbers to call out. "highlight" lays a band under them; "focus" fades every
   * other line. Empty or missing leaves all lines alike.
   */
  marks?: number[];
  markStyle?: "highlight" | "focus";
  /**
   * When the picture fits the code, the window grows no wider than this, in px at 1x, and
   * longer lines wrap. Missing lets the window grow with the longest line.
   */
  maxWidth?: number;
}

/**
 * A small mark in the corner of the background, such as a site's name. `svg` is drawn in a
 * box of `width` by `height` px and needs no font, so it looks the same in every export.
 */
export interface Credit {
  svg: string;
  width: number;
  height: number;
}

export const FONT_FAMILY = "Atkinson Hyperlegible Mono";
const FONT_STACK = `'${FONT_FAMILY}', ui-monospace, 'SF Mono', Menlo, Consolas, monospace`;
const SANS_STACK = "'Atkinson Hyperlegible Next', ui-sans-serif, system-ui, sans-serif";

export interface Rendered {
  svg: string;
  width: number;
  height: number;
  /** Lines cut off because they do not fit in a fixed size. */
  hidden: number;
  /** Where the code sits in the picture, so a page can lay a text field over it. */
  text: { x: number; y: number; width: number; height: number; lineHeight: number };
}

/** `measure` gives the drawn width of a line at the look's font size. */
export function renderSnap(
  code: Highlighted,
  look: SnapLook,
  measure: (text: string) => number,
  options: {
    uid?: string;
    fontCss?: string;
    /** The mono font's family name where it differs, as when a server loads the files itself. */
    fontFamily?: string;
    /**
     * Splits a line into pieces that each get their own text element, placed by `measure`.
     * Some renderers pick one font for a whole text element, so a line with a letter the
     * mono font lacks would otherwise be drawn entirely in the fallback font.
     */
    pieces?: (text: string) => string[];
    photo?: Photo | null;
    credit?: Credit | null;
  } = {},
): Rendered {
  const uid = options.uid ?? "snap";
  const { fontSize, frame, padding } = look;
  const lineHeight = Math.round(fontSize * 1.6);
  const bar = frame === "none" ? 0 : 38;
  const padX = 22;
  const padY = frame === "none" ? 20 : 12;
  const lines = trimTrailingBlank(code.lines);
  const digits = String(lines.length).length;
  const gutter = look.lineNumbers ? measure("9".repeat(digits)) + 18 : 0;
  const titleRoom = look.title && frame !== "none" ? measure(look.title) * 0.9 + 180 : 0;
  const rowWidth = (row: ThemedToken[]) => measure(row.map((t) => t.content).join(""));

  let rows: Row[] = lines.map((tokens, i) => ({ tokens, n: i + 1, src: i + 1 }));
  let width: number;
  let height: number;
  let winW: number;
  let hidden = 0;
  if (look.size) {
    // A fixed size: long lines wrap to the room there is, and lines past the bottom are cut.
    width = look.size.w;
    height = look.size.h;
    const room = Math.max(240, width - padding * 2);
    const textRoom = Math.max(60, room - gutter - padX * 2);
    rows = lines.flatMap((tokens, i) =>
      wrap(tokens, textRoom, measure).map((t, k) => ({
        tokens: t,
        n: k === 0 ? i + 1 : null,
        src: i + 1,
      })),
    );
    const widest = Math.max(0, ...rows.map((r) => rowWidth(r.tokens)));
    winW = Math.ceil(Math.min(room, Math.max(280, titleRoom, widest + gutter + padX * 2)));
    const fit = Math.max(
      1,
      Math.floor((Math.max(120, height - padding * 2) - bar - padY * 2) / lineHeight),
    );
    if (rows.length > fit) {
      hidden = rows.length - fit;
      rows = rows.slice(0, fit);
    }
  } else {
    const textWidth = Math.max(0, ...lines.map(rowWidth));
    const cap = look.maxWidth ? Math.max(280, look.maxWidth) : Number.POSITIVE_INFINITY;
    const textRoom = cap - gutter - padX * 2;
    if (textWidth > textRoom) {
      rows = lines.flatMap((tokens, i) =>
        wrap(tokens, textRoom, measure).map((t, k) => ({
          tokens: t,
          n: k === 0 ? i + 1 : null,
          src: i + 1,
        })),
      );
    }
    const widest = Math.max(0, ...rows.map((r) => rowWidth(r.tokens)));
    winW = Math.ceil(Math.min(cap, Math.max(280, titleRoom, widest + gutter + padX * 2)));
    width = winW + padding * 2;
    height = 0;
  }
  const winH = Math.ceil(bar + padY * 2 + Math.max(1, rows.length) * lineHeight);
  if (!look.size) height = winH + padding * 2;
  const left = Math.round((width - winW) / 2);
  const topEdge = Math.round((height - winH) / 2);
  const framed = width > winW || height > winH;

  // A width cap can leave less room than the title needs: shorten it to fit the bar.
  const title = look.title ? fitTitle(look.title, winW, measure) : "";
  const chrome = code.light ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.10)";
  const muted = withAlpha(code.fg, 0.55);
  const radius = framed ? 11 : 0;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );
  if (options.fontCss) parts.push(`<style>${options.fontCss}</style>`);
  if (framed) {
    parts.push(
      look.background === "photo" && options.photo
        ? photoBackground(options.photo, width, height, look, uid)
        : backgroundById(look.background).draw(width, height, uid),
    );
  }
  if (look.shadow && framed) {
    parts.push(
      `<defs><filter id="${uid}-shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="${Math.round(padding * 0.25 + 8)}" stdDeviation="${Math.round(padding * 0.3 + 10)}" flood-color="#000" flood-opacity="0.42"/></filter></defs>`,
    );
  }
  parts.push(`<g transform="translate(${left} ${topEdge})">`);
  parts.push(
    `<rect width="${winW}" height="${winH}" rx="${radius}" fill="${code.bg}"${look.shadow && framed ? ` filter="url(#${uid}-shadow)"` : ""}/>`,
  );
  parts.push(
    `<rect x="0.5" y="0.5" width="${winW - 1}" height="${winH - 1}" rx="${Math.max(0, radius - 0.5)}" fill="none" stroke="${chrome}"/>`,
  );

  if (frame === "mac") {
    const lights = ["#ff5f57", "#febc2e", "#28c840"];
    lights.forEach((c, i) => {
      parts.push(`<circle cx="${20 + i * 20}" cy="${bar / 2 + 1}" r="6" fill="${c}"/>`);
    });
    if (title) {
      parts.push(
        `<text x="${winW / 2}" y="${bar / 2 + 5}" text-anchor="middle" font-family="${SANS_STACK}" font-size="13" fill="${muted}">${escapeXml(title)}</text>`,
      );
    }
  } else if (frame === "windows") {
    if (title) {
      parts.push(
        `<text x="18" y="${bar / 2 + 5}" font-family="${SANS_STACK}" font-size="13" fill="${muted}">${escapeXml(title)}</text>`,
      );
    }
    const y = bar / 2 + 1;
    const x = winW - 26;
    parts.push(
      `<g stroke="${muted}" stroke-width="1.2" fill="none"><path d="M${x - 92},${y} h10"/><rect x="${x - 51}" y="${y - 5}" width="10" height="10"/><path d="M${x - 5},${y - 5} l10,10 M${x + 5},${y - 5} l-10,10"/></g>`,
    );
  }
  if (frame !== "none") {
    parts.push(`<path d="M0,${bar} H${winW}" stroke="${chrome}"/>`);
  }

  const top = bar + padY;
  const marked = new Set(look.marks ?? []);
  const style = marked.size > 0 ? (look.markStyle ?? "highlight") : null;
  if (style === "highlight") {
    // One band per run of marked rows, edge to edge, with a thin bar on the left.
    const band = withAlpha(code.fg, code.light ? 0.08 : 0.09);
    const edge = withAlpha(code.fg, 0.5);
    let start = -1;
    rows.forEach((row, i) => {
      const on = marked.has(row.src);
      if (on && start < 0) start = i;
      const last = i === rows.length - 1;
      if (start >= 0 && (!on || last)) {
        const end = on && last ? i + 1 : i;
        const y = top + start * lineHeight;
        const h = (end - start) * lineHeight;
        parts.push(`<rect x="0" y="${y}" width="${winW}" height="${h}" fill="${band}"/>`);
        parts.push(`<rect x="0" y="${y}" width="3" height="${h}" fill="${edge}"/>`);
        start = -1;
      }
    });
  }
  const mono = options.fontFamily ? `'${options.fontFamily}', ${FONT_STACK}` : FONT_STACK;
  parts.push(`<g font-family="${mono}" font-size="${fontSize}" style="white-space:pre">`);
  rows.forEach((row, i) => {
    const y = top + i * lineHeight + lineHeight * 0.72;
    const faded = style === "focus" && !marked.has(row.src);
    if (faded) parts.push('<g opacity="0.32">');
    if (look.lineNumbers && row.n !== null) {
      parts.push(
        `<text x="${padX + gutter - 18}" y="${y}" text-anchor="end" fill="${withAlpha(code.fg, 0.35)}">${row.n}</text>`,
      );
    }
    if (row.tokens.length > 0 && options.pieces) {
      let before = "";
      for (const t of row.tokens) {
        for (const piece of options.pieces(t.content)) {
          if (piece.trim()) {
            const x = (padX + gutter + measure(before)).toFixed(2);
            const one = span({ ...t, content: piece });
            parts.push(`<text x="${x}" y="${y}" xml:space="preserve">${one}</text>`);
          }
          before += piece;
        }
      }
    } else if (row.tokens.length > 0) {
      const spans = row.tokens.map(span).join("");
      parts.push(`<text x="${padX + gutter}" y="${y}" xml:space="preserve">${spans}</text>`);
    }
    if (faded) parts.push("</g>");
  });
  parts.push("</g></g>");
  // The credit sits under the window, at the right, only where the background leaves room.
  const below = height - (topEdge + winH);
  const credit = options.credit;
  if (credit && framed && below >= credit.height + 12) {
    const x = width - credit.width - Math.min(16, Math.max(8, below / 4));
    const y = height - credit.height - Math.min(12, Math.max(6, (below - credit.height) / 3));
    parts.push(`<g transform="translate(${Math.round(x)} ${Math.round(y)})">${credit.svg}</g>`);
  }
  parts.push("</svg>");
  const text = {
    x: left + padX + gutter,
    y: topEdge + top,
    width: Math.max(0, winW - padX * 2 - gutter),
    height: Math.max(0, winH - top - padY),
    lineHeight,
  };
  return { svg: parts.join(""), width, height, hidden, text };
}

/** The title, cut short with an ellipsis where the bar is too narrow for all of it. */
function fitTitle(title: string, winW: number, measure: (text: string) => number): string {
  const room = (winW - 180) / 0.9;
  if (measure(title) <= room) return title;
  let cut = title;
  while (cut.length > 1 && measure(`${cut}…`) > room) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** The photo covers the picture; blurred edges are pushed outside so they do not fade. */
function photoBackground(photo: Photo, w: number, h: number, look: SnapLook, uid: string): string {
  const blur = Math.max(0, look.photoBlur);
  const grow = blur * 3;
  const parts = [`<defs><clipPath id="${uid}-clip"><rect width="${w}" height="${h}"/></clipPath>`];
  if (blur > 0) {
    parts.push(
      `<filter id="${uid}-blur" x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation="${blur}"/></filter>`,
    );
  }
  parts.push("</defs>");
  parts.push(
    `<g clip-path="url(#${uid}-clip)"><image href="${photo.url}" x="${-grow}" y="${-grow}" width="${w + grow * 2}" height="${h + grow * 2}" preserveAspectRatio="xMidYMid slice"${blur > 0 ? ` filter="url(#${uid}-blur)"` : ""}/></g>`,
  );
  if (look.photoDim > 0) {
    parts.push(
      `<rect width="${w}" height="${h}" fill="#000" opacity="${look.photoDim.toFixed(2)}"/>`,
    );
  }
  return parts.join("");
}

interface Row {
  tokens: ThemedToken[];
  /** The source line number, on the first row of a wrapped line only. */
  n: number | null;
  /** The source line this row belongs to, on every row of a wrapped line. */
  src: number;
}

/** Splits a line into rows no wider than `room`, at the last space when there is one. */
export function wrap(
  line: ThemedToken[],
  room: number,
  measure: (text: string) => number,
): ThemedToken[][] {
  const chars = line.flatMap((t) => [...t.content].map((ch) => ({ ch, t })));
  if (chars.length === 0) return [[]];
  const rows: (typeof chars)[] = [];
  let row: typeof chars = [];
  for (const c of chars) {
    row.push(c);
    const text = row.map((x) => x.ch).join("");
    if (row.length > 1 && measure(text) > room) {
      // Count in code points, as `row` does, so an emoji before the space cannot shift the cut.
      let indent = 0;
      while (indent < row.length && /\s/.test(row[indent].ch)) indent++;
      let space = row.length - 2;
      while (space > indent && row[space].ch !== " ") space--;
      const cut = space > indent ? space + 1 : row.length - 1;
      rows.push(row.slice(0, cut));
      row = row.slice(cut);
    }
  }
  rows.push(row);
  return rows.map((r) => {
    const out: ThemedToken[] = [];
    for (const { ch, t } of r) {
      const last = out.at(-1);
      if (last && last.color === t.color && last.fontStyle === t.fontStyle) last.content += ch;
      else out.push({ content: ch, color: t.color, fontStyle: t.fontStyle, offset: 0 });
    }
    return out;
  });
}

function span(t: ThemedToken): string {
  const style = t.fontStyle ?? 0;
  const attrs = [`fill="${t.color ?? "currentColor"}"`];
  if (style & 1) attrs.push(`font-style="italic"`);
  if (style & 2) attrs.push(`font-weight="700"`);
  if (style & 4) attrs.push(`text-decoration="underline"`);
  return `<tspan ${attrs.join(" ")}>${escapeXml(t.content)}</tspan>`;
}

function trimTrailingBlank(lines: ThemedToken[][]): ThemedToken[][] {
  let end = lines.length;
  while (end > 1 && lines[end - 1].every((t) => t.content.trim() === "")) end--;
  return lines.slice(0, end);
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})/i.exec(hex);
  if (!m) return hex;
  return `#${m[1]}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0")}`;
}
