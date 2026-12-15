import { useUi } from "@/shell/store";
import { inTauri } from "./rpc";

/**
 * What the app shell does outside its windows: notifications, the tray's text,
 * the login item and the Dock icon. In the browser preview these say what the
 * app would do, or do nothing.
 */

export interface ShellSettings {
  menuBarOnly: boolean;
  startAtLogin: boolean;
}

export interface TraySummary {
  tooltip: string;
  /** One line per profile, for trays that only open a menu (Linux). */
  lines: string[];
  /** Short text next to the icon (macOS); null shows the icon alone. */
  title: string | null;
}

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(command, args);
}

const preview: ShellSettings = { menuBarOnly: false, startAtLogin: false };

export async function shellSettings(): Promise<ShellSettings> {
  return inTauri() ? invoke<ShellSettings>("shell_settings") : { ...preview };
}

export async function setMenuBarOnly(on: boolean): Promise<void> {
  if (inTauri()) return invoke("set_menu_bar_only", { on });
  preview.menuBarOnly = on;
  useUi.getState().toast(on ? "The app hides its Dock icon" : "The app shows its Dock icon");
}

/** Returns whether the login item is now on. */
export async function setStartAtLogin(on: boolean): Promise<boolean> {
  if (inTauri()) return invoke<boolean>("set_start_at_login", { on });
  preview.startAtLogin = on;
  useUi
    .getState()
    .toast(on ? "The app starts when you log in" : "The app no longer starts at login");
  return on;
}

export async function notify(title: string, body: string): Promise<void> {
  if (inTauri()) return invoke("notify", { title, body });
  useUi.getState().toast(`${title}: ${body}`);
}

export async function setTraySummary(summary: TraySummary): Promise<void> {
  if (inTauri()) await invoke("set_tray_summary", { summary });
}

export async function quitApp(): Promise<void> {
  if (inTauri()) return invoke("quit_app");
  useUi.getState().toast("The app quits");
}
