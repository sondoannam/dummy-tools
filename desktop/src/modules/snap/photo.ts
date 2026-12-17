import { inTauri } from "@/lib/rpc";
import { backgroundById } from "./backgrounds";

/**
 * A photo behind the window: one you pick or drop, or your desktop wallpaper. It is shrunk
 * to a JPEG data URL so it can sit inside the SVG and travel with the exported file.
 */

export interface Photo {
  url: string;
  w: number;
  h: number;
  name: string;
}

const LONGEST = 2560;
const KEY = "dummie.snap.photo";

async function toPhoto(img: CanvasImageSource, w: number, h: number, name: string): Promise<Photo> {
  const k = Math.min(1, LONGEST / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * k));
  canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This window cannot draw images");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { url: canvas.toDataURL("image/jpeg", 0.88), w: canvas.width, h: canvas.height, name };
}

async function load(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode();
  return img;
}

export async function photoFromFile(file: Blob, name: string): Promise<Photo> {
  if (!file.type.startsWith("image/")) throw new Error(`${name} is not an image`);
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    return await toPhoto(img, img.naturalWidth, img.naturalHeight, name);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The app asks the system for the wallpaper file. The browser preview cannot, so it paints a
 * stand-in from one of the scenes.
 */
export async function wallpaper(): Promise<Photo> {
  if (inTauri()) {
    // The shell reads the file and hands its bytes over, so the canvas is never tainted.
    const { invoke } = await import("@tauri-apps/api/core");
    const file = await invoke<{ name: string; mime: string; base64: string }>("desktop_wallpaper");
    const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
    return photoFromFile(new Blob([bytes], { type: file.mime }), file.name);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">${backgroundById("night-sea").draw(1920, 1080, "wp")}</svg>`;
  const img = await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  return toPhoto(img, 1920, 1080, "Sample wallpaper");
}

export function savedPhoto(): Photo | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? "null") as Photo | null;
    return p && typeof p.url === "string" ? p : null;
  } catch {
    return null;
  }
}

/** Kept between visits when there is room; a big photo may only last this session. */
export function keepPhoto(p: Photo | null) {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p));
    else localStorage.removeItem(KEY);
  } catch {
    localStorage.removeItem(KEY);
  }
}
