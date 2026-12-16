import type { ThemedToken } from "shiki/core";
import { backgroundById } from "./backgrounds";
import type { Highlighted } from "./highlight";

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
}

export const FONT_FAMILY = "Atkinson Hyperlegible Mono";
const FONT_STACK = `'${FONT_FAMILY}', ui-monospace, 'SF Mono', Menlo, Consolas, monospace`;
const SANS_STACK = "'Atkinson Hyperlegible Next', ui-sans-serif, system-ui, sans-serif";

export interface Rendered {
  svg: string;
  width: number;
  height: number;
}

/** `measure` gives the drawn width of a line at the look's font size. */
export function renderSnap(
  code: Highlighted,
  look: SnapLook,
  measure: (text: string) => number,
  options: { uid?: string; fontCss?: string } = {},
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
  const textWidth = Math.max(0, ...lines.map((l) => measure(l.map((t) => t.content).join(""))));
  const titleRoom = look.title && frame !== "none" ? measure(look.title) * 0.9 + 180 : 0;
  const winW = Math.ceil(Math.max(280, titleRoom, textWidth + gutter + padX * 2));
  const winH = Math.ceil(bar + padY * 2 + Math.max(1, lines.length) * lineHeight);
  const width = winW + padding * 2;
  const height = winH + padding * 2;

  const chrome = code.light ? "rgba(0,0,0,0.10)" : "rgba(255,255,255,0.10)";
  const muted = withAlpha(code.fg, 0.55);
  const radius = padding === 0 ? 0 : 11;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
  );
  if (options.fontCss) parts.push(`<style>${options.fontCss}</style>`);
  if (padding > 0) parts.push(backgroundById(look.background).draw(width, height, uid));
  if (look.shadow && padding > 0) {
    parts.push(
      `<defs><filter id="${uid}-shadow" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="${Math.round(padding * 0.25 + 8)}" stdDeviation="${Math.round(padding * 0.3 + 10)}" flood-color="#000" flood-opacity="0.42"/></filter></defs>`,
    );
  }
  parts.push(`<g transform="translate(${padding} ${padding})">`);
  parts.push(
    `<rect width="${winW}" height="${winH}" rx="${radius}" fill="${code.bg}"${look.shadow && padding > 0 ? ` filter="url(#${uid}-shadow)"` : ""}/>`,
  );
  parts.push(
    `<rect x="0.5" y="0.5" width="${winW - 1}" height="${winH - 1}" rx="${Math.max(0, radius - 0.5)}" fill="none" stroke="${chrome}"/>`,
  );

  if (frame === "mac") {
    const lights = ["#ff5f57", "#febc2e", "#28c840"];
    lights.forEach((c, i) => {
      parts.push(`<circle cx="${20 + i * 20}" cy="${bar / 2 + 1}" r="6" fill="${c}"/>`);
    });
    if (look.title) {
      parts.push(
        `<text x="${winW / 2}" y="${bar / 2 + 5}" text-anchor="middle" font-family="${SANS_STACK}" font-size="13" fill="${muted}">${escapeXml(look.title)}</text>`,
      );
    }
  } else if (frame === "windows") {
    if (look.title) {
      parts.push(
        `<text x="18" y="${bar / 2 + 5}" font-family="${SANS_STACK}" font-size="13" fill="${muted}">${escapeXml(look.title)}</text>`,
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
  parts.push(`<g font-family="${FONT_STACK}" font-size="${fontSize}" style="white-space:pre">`);
  lines.forEach((line, i) => {
    const y = top + i * lineHeight + lineHeight * 0.72;
    if (look.lineNumbers) {
      parts.push(
        `<text x="${padX + gutter - 18}" y="${y}" text-anchor="end" fill="${withAlpha(code.fg, 0.35)}">${i + 1}</text>`,
      );
    }
    if (line.length === 0) return;
    const spans = line.map(span).join("");
    parts.push(`<text x="${padX + gutter}" y="${y}" xml:space="preserve">${spans}</text>`);
  });
  parts.push("</g></g></svg>");
  return { svg: parts.join(""), width, height };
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
