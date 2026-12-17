import { useUi } from "@/shell/store";
import { rememberFolder } from "./folders";
import { goTo, onSurface } from "./nav";
import { inTauri } from "./rpc";
import { useTabs } from "./tabs";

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

/**
 * Claude Code arguments that carry on a conversation in another profile. Claude Code
 * finds a conversation by id only in its own profile, so the transcript goes by its
 * path; `--fork-session` copies it there and leaves the original alone (decision 0005).
 */
export function continueArgs(session: { file: string }): string[] {
  return ["--resume", session.file, "--fork-session"];
}

/** The event the popover sends the main window to open a tab there. */
export const OPEN_TAB_EVENT = "dummie://open-tab";

/**
 * Start Claude Code for a profile: in a tab of the app, or in the terminal app,
 * as Settings say. `external` asks for the terminal app whatever the setting.
 */
export async function openTerminal(
  req: TerminalRequest,
  options: { external?: boolean } = {},
): Promise<void> {
  if (req.cwd) rememberFolder(req.cwd);
  const { terminal, toast, openIn } = useUi.getState();
  const claudePath = useUi.getState().claudePath.trim();
  if (openIn === "app" && !options.external) {
    if (onSurface() === "main") {
      useTabs.getState().add({ ...req, claude: claudePath || null });
      goTo("/terminals");
      return;
    }
    if (inTauri()) {
      // The popover hands the tab to the main window, which owns the tabs.
      const { emitTo } = await import("@tauri-apps/api/event");
      const { invoke } = await import("@tauri-apps/api/core");
      await emitTo("main", OPEN_TAB_EVENT, req);
      await invoke("show_main_window");
      return;
    }
  }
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

/** claude.ai's connectors page, where an account connects Gmail, Drive and the like. */
export const CONNECTORS_PAGE = "https://claude.ai/settings/connectors";

/** Open claude.ai's connectors page in the browser. */
export async function openConnectorsPage(): Promise<void> {
  if (inTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    try {
      await invoke("open_connectors_page");
    } catch (error) {
      useUi.getState().toast(`Could not open the browser: ${String(error)}`, CONNECTORS_PAGE);
    }
    return;
  }
  window.open(CONNECTORS_PAGE, "_blank", "noopener");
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

/** Ask for a folder (the desktop app only); null when none was chosen. */
export async function chooseFolder(): Promise<string | null> {
  if (!inTauri()) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({ directory: true, multiple: false });
  return typeof picked === "string" ? picked : null;
}
