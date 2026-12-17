import monoLatin400 from "@fontsource/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-400-normal.woff2?url";
import monoLatin700 from "@fontsource/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-700-normal.woff2?url";
import monoExt400 from "@fontsource/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-ext-400-normal.woff2?url";
import monoExt700 from "@fontsource/atkinson-hyperlegible-mono/files/atkinson-hyperlegible-mono-latin-ext-700-normal.woff2?url";
import { inTauri } from "@/lib/rpc";
import { FONT_FAMILY } from "./render";

/**
 * An SVG drawn into an <img> cannot reach the page's fonts, so the exported file carries the
 * mono font inside it. Ranges match the @fontsource subsets.
 */

const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT =
  "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

const FACES = [
  { url: monoLatin400, weight: 400, range: LATIN },
  { url: monoLatin700, weight: 700, range: LATIN },
  { url: monoExt400, weight: 400, range: LATIN_EXT },
  { url: monoExt700, weight: 700, range: LATIN_EXT },
];

let fontCss: Promise<string> | null = null;

export function embeddedFontCss(): Promise<string> {
  fontCss ??= Promise.all(
    FACES.map(async (f) => {
      const bytes = new Uint8Array(await (await fetch(f.url)).arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return `@font-face{font-family:'${FONT_FAMILY}';font-weight:${f.weight};src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2');unicode-range:${f.range};}`;
    }),
  )
    .then((faces) => faces.join(""))
    .catch(() => {
      fontCss = null;
      return "";
    });
  return fontCss;
}

/** Draws the SVG at `scale` and returns a PNG. */
export async function toPng(svg: string, width: number, height: number, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This window cannot draw images");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Could not make the PNG"))),
        "image/png",
      ),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Saves the picture. The app asks where in the system's Save dialog and answers the saved
 * path, or null when cancelled; the browser downloads it and answers the file name.
 */
export async function savePicture(blob: Blob, name: string): Promise<string | null> {
  if (!inTauri()) {
    download(blob, name);
    return name;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("save_picture", { name, base64: await toBase64(blob) });
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the picture"));
    reader.readAsDataURL(blob);
  });
}

/** The clipboard's text: from the shell in the app, from the browser otherwise. */
export async function clipboardText(): Promise<string> {
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<string>("clipboard_text");
  }
  return navigator.clipboard.readText();
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Puts the picture on the clipboard. The app hands it to the shell, since WKWebView may refuse;
 * the browser gets the PNG as a promise so Safari keeps the click.
 */
export async function copyPng(png: Promise<Blob>): Promise<boolean> {
  try {
    if (inTauri()) {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("copy_picture", { base64: await toBase64(await png) });
      return true;
    }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return true;
  } catch {
    return false;
  }
}

/** A width measurer for the mono font, from a canvas, once the font has loaded. */
export async function monoMeasurer(fontSize: number): Promise<(text: string) => number> {
  const font = `${fontSize}px '${FONT_FAMILY}'`;
  try {
    await document.fonts.load(font);
    await document.fonts.load(`700 ${font}`);
  } catch {
    /* fall back to whatever the canvas has */
  }
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return (t) => t.length * fontSize * 0.6;
  ctx.font = `${font}, ui-monospace, Menlo, monospace`;
  return (text) => ctx.measureText(text).width;
}
