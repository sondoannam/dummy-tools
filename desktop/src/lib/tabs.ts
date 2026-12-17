import { create } from "zustand";
import { inTauri } from "./rpc";

/**
 * Terminal tabs inside the app. The list lives in a store; each tab's xterm.js
 * terminal and its pseudo-terminal live in `sessions`, outside React, so a tab
 * keeps its screen and its running Claude Code while you look at other pages.
 */

export interface TabRequest {
  profile: string;
  /** The profile's config folder, set as CLAUDE_CONFIG_DIR. */
  configDir: string;
  isDefault?: boolean;
  cwd?: string;
  /** Arguments for `claude`, e.g. ["--resume", id, "--fork-session"]. */
  args?: string[];
  /** The program to run instead of `claude`. */
  claude?: string | null;
}

export interface Tab extends TabRequest {
  key: string;
  state: "starting" | "running" | "ended" | "failed";
  /** Exit code once the shell has ended, or the reason it could not start. */
  note?: string;
}

interface TabsState {
  tabs: Tab[];
  active: string | null;
  add: (request: TabRequest) => string;
  close: (key: string) => void;
  select: (key: string) => void;
  mark: (key: string, state: Tab["state"], note?: string) => void;
}

let counter = 0;

export const useTabs = create<TabsState>((set, get) => ({
  tabs: [],
  active: null,
  add: (request) => {
    counter += 1;
    const key = `t${counter}`;
    set((s) => ({ tabs: [...s.tabs, { ...request, key, state: "starting" }], active: key }));
    return key;
  },
  close: (key) => {
    endSession(key);
    const { tabs, active } = get();
    const at = tabs.findIndex((t) => t.key === key);
    const rest = tabs.filter((t) => t.key !== key);
    const next = active === key ? (rest[Math.min(at, rest.length - 1)]?.key ?? null) : active;
    set({ tabs: rest, active: next });
  },
  select: (active) => set({ active }),
  mark: (key, state, note) =>
    set((s) => ({ tabs: s.tabs.map((t) => (t.key === key ? { ...t, state, note } : t)) })),
}));

/** The folder name a tab shows, from its working folder. */
export function folderName(cwd?: string): string {
  if (!cwd) return "home";
  const parts = cwd.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] ?? cwd;
}

// ------------------------------------------------------------------ sessions

type PtyEvent = { kind: "data"; data: string } | { kind: "exit"; code: number | null };

interface Session {
  host: HTMLDivElement;
  term: import("@xterm/xterm").Terminal;
  fit: import("@xterm/addon-fit").FitAddon;
  pty: number | null;
  input: PtyInput;
  observer: ResizeObserver | null;
}

/**
 * What the terminal sends to its pty: keystrokes and the terminal's own answers.
 * Windows' ConPTY asks where the cursor is as soon as it starts, before the pty's
 * id has come back, and waits for the answer; so what comes early is kept and
 * sent once the pty is there.
 */
export class PtyInput {
  private id: number | null = null;
  private early: string[] = [];
  private ended = false;

  constructor(private readonly send: (id: number, data: string) => void) {}

  write(data: string): void {
    if (this.ended) return;
    if (this.id === null) this.early.push(data);
    else this.send(this.id, data);
  }

  ready(id: number): void {
    this.id = id;
    for (const data of this.early.splice(0)) this.send(id, data);
  }

  /** The pty is gone: nothing more is sent or kept. */
  end(): void {
    this.ended = true;
    this.id = null;
    this.early = [];
  }
}

const sessions = new Map<string, Session>();

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(command, args);
}

function decode(base64: string): Uint8Array {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

const THEME = {
  background: "#101214",
  foreground: "#d6d9dc",
  cursor: "#d6d9dc",
  selectionBackground: "#3a4148",
  black: "#1b1e21",
  red: "#ef6b6b",
  green: "#7fd1a0",
  yellow: "#e8c46a",
  blue: "#78a9f0",
  magenta: "#c99af0",
  cyan: "#6fcfd6",
  white: "#d6d9dc",
  brightBlack: "#5b636b",
};

async function start(tab: Tab, session: Session): Promise<void> {
  const { term } = session;
  const { mark } = useTabs.getState();
  if (!inTauri()) {
    // The browser preview has no terminals: show what the tab would run.
    const env = tab.isDefault ? "" : `CLAUDE_CONFIG_DIR=${tab.configDir} `;
    term.write(`\x1b[90m${tab.cwd ?? "~"} on profile ${tab.profile}\x1b[0m\r\n`);
    term.write(`\x1b[32m❯\x1b[0m ${env}claude ${(tab.args ?? []).join(" ")}\r\n`);
    term.write("\x1b[90mThe desktop app runs Claude Code here.\x1b[0m\r\n");
    mark(tab.key, "running");
    return;
  }
  const { Channel } = await import("@tauri-apps/api/core");
  const events = new Channel<PtyEvent>();
  events.onmessage = (event) => {
    if (event.kind === "data") {
      term.write(decode(event.data));
      return;
    }
    session.pty = null;
    session.input.end();
    const code = event.code === null ? "" : ` (exit code ${event.code})`;
    term.write(
      `\r\n\x1b[90m[The shell ended${code}. Close this tab or open a new one.]\x1b[0m\r\n`,
    );
    mark(tab.key, "ended", event.code === null ? undefined : String(event.code));
  };
  try {
    session.pty = await invoke<number>("pty_open", {
      request: {
        configDir: tab.configDir,
        isDefault: !!tab.isDefault,
        cwd: tab.cwd ?? null,
        args: tab.args ?? [],
        claude: tab.claude ?? null,
      },
      cols: term.cols,
      rows: term.rows,
      onEvent: events,
    });
    if (!sessions.has(tab.key)) {
      // Closed while starting.
      void invoke("pty_kill", { id: session.pty });
      return;
    }
    session.input.ready(session.pty);
    mark(tab.key, "running");
  } catch (error) {
    session.input.end();
    term.write(`\x1b[31mCould not start: ${String(error)}\x1b[0m\r\n`);
    mark(tab.key, "failed", String(error));
  }
}

const MONO = '"Atkinson Hyperlegible Mono", ui-monospace, Menlo, Consolas, monospace';

/**
 * xterm.js measures one character when it opens. If the app's mono font is still
 * loading it measures the fallback, and letters overlap once the font arrives.
 */
async function monoFontReady(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  try {
    await Promise.race([
      document.fonts.load('13px "Atkinson Hyperlegible Mono"'),
      new Promise((done) => setTimeout(done, 1500)),
    ]);
  } catch {
    // The fallback font is fine.
  }
}

/**
 * Show a tab's terminal inside `container`, creating it (and starting its shell)
 * the first time. Returns a function that takes it out again without ending it.
 */
export async function attach(key: string, container: HTMLElement): Promise<() => void> {
  let session = sessions.get(key);
  if (!session) {
    const tab = useTabs.getState().tabs.find((t) => t.key === key);
    if (!tab) return () => {};
    const [{ Terminal }, { FitAddon }] = await Promise.all([
      import("@xterm/xterm"),
      import("@xterm/addon-fit"),
      monoFontReady(),
    ]);
    if (sessions.has(key)) return attach(key, container);
    // Closed while the terminal code or the font was loading: start nothing.
    if (!useTabs.getState().tabs.some((t) => t.key === key)) return () => {};
    const host = document.createElement("div");
    host.className = "h-full w-full";
    const term = new Terminal({
      fontFamily: MONO,
      fontSize: 13,
      cursorBlink: true,
      allowProposedApi: false,
      theme: THEME,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    const input = new PtyInput((id, data) => {
      void invoke("pty_write", { id, data }).catch(() => {});
    });
    session = { host, term, fit, pty: null, input, observer: null };
    sessions.set(key, session);
    container.appendChild(host);
    term.open(host);
    try {
      fit.fit();
    } catch {
      // Not laid out yet; the observer fits it once it is.
    }
    const s = session;
    term.onData((data) => s.input.write(data));
    term.onResize(({ cols, rows }) => {
      if (s.pty !== null) void invoke("pty_resize", { id: s.pty, cols, rows }).catch(() => {});
    });
    void start(tab, session);
  } else {
    container.appendChild(session.host);
  }
  const s = session;
  const refit = () => {
    try {
      s.fit.fit();
    } catch {
      // Hidden tabs have no size.
    }
  };
  s.observer?.disconnect();
  s.observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(refit);
  s.observer?.observe(container);
  refit();
  s.term.focus();
  return () => {
    s.observer?.disconnect();
    s.observer = null;
    s.host.remove();
  };
}

function endSession(key: string): void {
  const session = sessions.get(key);
  if (!session) return;
  sessions.delete(key);
  session.observer?.disconnect();
  if (session.pty !== null && inTauri()) void invoke("pty_kill", { id: session.pty });
  session.term.dispose();
  session.host.remove();
}
