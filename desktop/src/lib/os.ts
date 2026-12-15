import { useUi } from "@/shell/store";
import { inTauri } from "./rpc";

/**
 * Things only the Rust shell can do: open a terminal, reveal a file, copy text.
 * In the browser preview each one says what the app would do instead.
 */

export interface TerminalRequest {
  /** The profile's config folder, set as CLAUDE_CONFIG_DIR. */
  configDir: string;
  profile: string;
  cwd?: string;
  /** Arguments for `claude`, e.g. ["--resume", id]. */
  args?: string[];
}

export async function openTerminal(req: TerminalRequest): Promise<void> {
  const command = ["claude", ...(req.args ?? [])].join(" ");
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_terminal", { request: req });
    return;
  }
  useUi
    .getState()
    .toast(
      `The app opens your terminal${req.cwd ? ` in ${req.cwd.split("/").pop()}` : ""} with profile ${req.profile}`,
      `CLAUDE_CONFIG_DIR=${req.configDir} ${command}`,
    );
}

export async function reveal(path: string): Promise<void> {
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("reveal", { path });
    return;
  }
  useUi.getState().toast("The app shows this file in Finder or Explorer", path);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
