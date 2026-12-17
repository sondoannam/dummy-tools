import badge from "../../src-tauri/icons/appearance/badge.png";
import hand from "../../src-tauri/icons/appearance/hand.png";
import marker from "../../src-tauri/icons/appearance/marker.png";
import { inTauri } from "./rpc";

/**
 * The app icon's looks. The installed app's file always carries the marker; the one
 * picked here shows in the Dock (macOS) or the taskbar while the app runs.
 */
export const APP_ICONS = [
  { id: "marker", name: "Marker", hint: "Light", src: marker },
  { id: "badge", name: "Badge", hint: "Dark", src: badge },
  { id: "hand", name: "Hand of profiles", hint: "Teal", src: hand },
] as const;

export type AppIcon = (typeof APP_ICONS)[number]["id"];

export const isAppIcon = (value: string | null): value is AppIcon =>
  APP_ICONS.some((i) => i.id === value);

export function appIconSrc(id: AppIcon): string {
  return (APP_ICONS.find((i) => i.id === id) ?? APP_ICONS[0]).src;
}

/** Ask the shell to show this look. The browser preview has nothing to change. */
export async function applyAppIcon(id: AppIcon): Promise<void> {
  if (!inTauri()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("set_app_icon", { name: id });
  } catch {
    // An older shell keeps the icon it was built with.
  }
}
