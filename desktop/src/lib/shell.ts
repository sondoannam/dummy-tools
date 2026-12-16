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

export interface UpdateView {
  /** The version running now. */
  current: string;
  /** False in builds made without the updater's settings (local and test builds). */
  enabled: boolean;
  available: { version: string; notes: string | null; date: string | null } | null;
}

/** What the browser preview offers, so the Settings row can be seen with an update. */
const previewUpdate: UpdateView = {
  current: "0.1.0",
  enabled: true,
  available: {
    version: "0.2.0",
    notes: "Sample release notes for the preview.",
    date: "2026-12-20T09:00:00Z",
  },
};

export async function checkForUpdate(): Promise<UpdateView> {
  return inTauri() ? invoke<UpdateView>("update_check") : structuredClone(previewUpdate);
}

/** Installs the update the last check found and starts the new version. */
export async function installUpdate(): Promise<void> {
  if (inTauri()) return invoke("update_install");
  const next = previewUpdate.available?.version;
  if (next) {
    previewUpdate.current = next;
    previewUpdate.available = null;
  }
  useUi.getState().toast(`The app installs ${next ?? "the update"} and restarts`);
}
