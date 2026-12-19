import type { Credit } from "@snap/render";

/**
 * Chụp's marks. The wordmark is "chụp" drawn on one construction: a 13-unit round stroke,
 * bowls of radius 24, arches of radius 19, x-height from 48 to 96. Only the ch is joined, its
 * c running into the foot of the h along the baseline, because ch is one letter in Vietnamese.
 * They are strokes, not type, so they look the same everywhere and need no font.
 */

export const INK = "#161a24";
export const PAPER = "#ecebe6";

/** The box the wordmark is drawn in: viewBox="4 10 254 126". */
export const WORD_BOX = { x: 4, y: 10, w: 254, h: 126 };

export function wordmark(ink: string, stroke = 13): string {
  return (
    `<g fill="none" stroke="${ink}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M53 55 A24 24 0 1 0 36 96 H78"/><path d="M78 18 V96"/>` +
    `<path d="M78 70 A19 19 0 0 1 116 70 V96"/>` +
    `<path d="M140 48 V77 A19 19 0 0 0 178 77 V48 V96"/>` +
    `<path d="M202 48 V128"/><path d="M202 72 A24 24 0 1 1 250 72 A24 24 0 1 1 202 72"/>` +
    `</g><circle cx="159" cy="114" r="${(stroke * 7.5) / 13}" fill="${ink}"/>`
  );
}

/** The icon: the joined ch alone, in a 128 by 128 box. */
export function chMark(ink: string): string {
  return (
    `<g transform="translate(4 0)" fill="none" stroke="${ink}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M53 55 A24 24 0 1 0 36 96 H78"/><path d="M78 18 V96"/><path d="M78 70 A19 19 0 0 1 116 70 V96"/></g>`
  );
}

/** Backgrounds light enough at the bottom edge that the mark needs dark ink. */
const LIGHT_EDGE = new Set(["paper", "white", "topo", "candy", "citrus", "glacier", "karsts"]);

/** The small wordmark in the corner of exported pictures, or null where it would not read. */
export function creditFor(background: string): Credit | null {
  if (background === "none") return null;
  const height = 12;
  const k = height / WORD_BOX.h;
  const light = LIGHT_EDGE.has(background);
  return {
    width: Math.ceil(WORD_BOX.w * k),
    height,
    svg:
      `<g opacity="${light ? 0.55 : 0.72}" transform="scale(${k.toFixed(5)}) translate(${-WORD_BOX.x} ${-WORD_BOX.y})">` +
      `${wordmark(light ? INK : "#ffffff", 16)}</g>`,
  };
}
