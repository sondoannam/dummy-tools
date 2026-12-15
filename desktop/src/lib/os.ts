import { useUi } from "@/shell/store";
import { inTauri } from "./rpc";

/**
 * Things only the Rust shell can do: open a terminal, reveal a file, copy text.
 * In the browser preview each one says what the app would do instead.
 */

export interface TerminalRequest {
  /** The profile's config folder, set as CLAUDE_CONFIG_DIR. */
  configDir: string;
  /** The default profile runs with CLAUDE_CONFIG_DIR unset, as Claude Code expects. */
  isDefault?: boolean;
  profile: string;
  cwd?: string;
  /** Arguments for `claude`, e.g. ["--resume", id]. */
  args?: string[];
}

export async function openTerminal(req: TerminalRequest): Promise<void> {
  const { terminal, toast } = useUi.getState();
  const claudePath = useUi.getState().claudePath.trim();
  const command = [claudePath || "claude", ...(req.args ?? [])].join(" ");
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      await invoke("open_terminal", {
        request: { ...req, terminal, claude: claudePath || null },
      });
    } catch (error) {
      toast(`Could not open a terminal: ${String(error)}`, command);
    }
    return;
  }
  toast(
    `The app opens your terminal${req.cwd ? ` in ${req.cwd.split("/").pop()}` : ""} with profile ${req.profile}`,
    req.isDefault ? command : `CLAUDE_CONFIG_DIR=${req.configDir} ${command}`,
  );
}

export async function reveal(path: string): Promise<void> {
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      await invoke("reveal", { path });
    } catch (error) {
      useUi.getState().toast(`Could not show the file: ${String(error)}`, path);
    }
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

export interface TerminalChoice {
  id: string;
  name: string;
}

/** Terminals found on this computer; the browser preview lists the macOS ones. */
export async function listTerminals(): Promise<TerminalChoice[]> {
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<TerminalChoice[]>("terminals");
  }
  return [
    { id: "terminal", name: "Terminal" },
    { id: "iterm2", name: "iTerm2" },
    { id: "ghostty", name: "Ghostty" },
  ];
}
