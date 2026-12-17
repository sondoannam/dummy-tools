import { create } from "zustand";
import { type AppIcon, applyAppIcon, isAppIcon } from "@/lib/appIcon";

/** Colour themes. "system" follows the OS between light and dark. */
export const THEMES = [
  { id: "system", name: "Same as the system", mode: null },
  { id: "light", name: "Light", mode: "light" },
  { id: "dark", name: "Dark", mode: "dark" },
  { id: "graphite", name: "Graphite", mode: "dark" },
  { id: "studio", name: "Studio", mode: "dark" },
  { id: "paper", name: "Paper", mode: "light" },
  { id: "contrast", name: "High contrast", mode: "dark" },
] as const;

export type Theme = (typeof THEMES)[number]["id"];

const isTheme = (value: string | null): value is Theme => THEMES.some((t) => t.id === value);

interface Toast {
  id: number;
  text: string;
  /** A command or path to show under the text. */
  code?: string;
}

interface UiState {
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  /** Terminal id from the `terminals` command, or "auto" for the first one found. */
  terminal: string;
  setTerminal: (terminal: string) => void;
  /** Where Open and Continue start Claude Code: a tab in the app, or the terminal app. */
  openIn: "app" | "terminal";
  setOpenIn: (openIn: "app" | "terminal") => void;
  /** The program to run for Claude Code; empty means `claude` on PATH. */
  claudePath: string;
  setClaudePath: (path: string) => void;
  /** Share of the 5-hour limit at which the menu bar warns, 50 to 100. */
  warnAt: number;
  setWarnAt: (percent: number) => void;
  /** System notifications when a limit passes `warnAt` and when it is used up. */
  notifyOn: boolean;
  setNotifyOn: (on: boolean) => void;
  /** The busiest 5-hour share as text next to the menu bar icon (macOS). */
  trayTitle: boolean;
  setTrayTitle: (on: boolean) => void;
  /** Look for a new release when the app starts, and twice a day after that. */
  autoUpdate: boolean;
  setAutoUpdate: (on: boolean) => void;
  /** Glass behind the sidebar and the menu bar popover (macOS). Off in High contrast. */
  glass: boolean;
  setGlass: (on: boolean) => void;
  /** Which look the app icon shows in the Dock or taskbar. */
  appIcon: AppIcon;
  setAppIcon: (icon: AppIcon) => void;
  /** The welcome tour. It opens by itself the first time the app starts. */
  welcomeOpen: boolean;
  setWelcomeOpen: (open: boolean) => void;
  toasts: Toast[];
  toast: (text: string, code?: string) => void;
  dismiss: (id: number) => void;
}

function load(key: string): string | null {
  try {
    return localStorage.getItem(`dummie.${key}`);
  } catch {
    return null;
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(`dummie.${key}`, value);
  } catch {
    // Private windows may refuse storage; the choice still holds until reload.
  }
}

function savedTheme(): Theme {
  const t = load("theme");
  return isTheme(t) ? t : "system";
}

function savedAppIcon(): AppIcon {
  const icon = load("appIcon");
  return isAppIcon(icon) ? icon : "marker";
}

let next = 1;

/** UI state only. Everything that comes from the core lives in the query cache. */
export const useUi = create<UiState>((set) => ({
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  theme: savedTheme(),
  setTheme: (theme) => {
    save("theme", theme);
    set({ theme });
  },
  terminal: load("terminal") ?? "auto",
  setTerminal: (terminal) => {
    save("terminal", terminal);
    set({ terminal });
  },
  openIn: load("openIn") === "terminal" ? "terminal" : "app",
  setOpenIn: (openIn) => {
    save("openIn", openIn);
    set({ openIn });
  },
  claudePath: load("claudePath") ?? "",
  setClaudePath: (claudePath) => {
    save("claudePath", claudePath);
    set({ claudePath });
  },
  warnAt: Number(load("warnAt")) || 80,
  setWarnAt: (warnAt) => {
    save("warnAt", String(warnAt));
    set({ warnAt });
  },
  notifyOn: load("notifyOn") !== "off",
  setNotifyOn: (notifyOn) => {
    save("notifyOn", notifyOn ? "on" : "off");
    set({ notifyOn });
  },
  trayTitle: load("trayTitle") !== "off",
  setTrayTitle: (trayTitle) => {
    save("trayTitle", trayTitle ? "on" : "off");
    set({ trayTitle });
  },
  autoUpdate: load("autoUpdate") !== "off",
  setAutoUpdate: (autoUpdate) => {
    save("autoUpdate", autoUpdate ? "on" : "off");
    set({ autoUpdate });
  },
  glass: load("glass") !== "off",
  setGlass: (glass) => {
    save("glass", glass ? "on" : "off");
    set({ glass });
    applyGlass();
  },
  appIcon: savedAppIcon(),
  setAppIcon: (appIcon) => {
    save("appIcon", appIcon);
    set({ appIcon });
    void applyAppIcon(appIcon);
  },
  welcomeOpen:
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window && load("welcomed") !== "yes",
  setWelcomeOpen: (welcomeOpen) => {
    if (!welcomeOpen) save("welcomed", "yes");
    set({ welcomeOpen });
  },
  toasts: [],
  toast: (text, code) => {
    const id = next++;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, code }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 6000);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

// A page that hosts the browser preview may set the theme on <html> before we run.
const hostTheme =
  typeof document !== "undefined" && !("__TAURI_INTERNALS__" in window)
    ? document.documentElement.dataset.theme
    : undefined;

/** Put the chosen theme on <html>, following the system (or the host page) when asked to. */
export function applyTheme(theme: Theme): () => void {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const set = () => {
    const systemDark =
      hostTheme === "dark" || hostTheme === "light" ? hostTheme === "dark" : media.matches;
    const name = theme === "system" ? (systemDark ? "dark" : "light") : theme;
    const mode = THEMES.find((t) => t.id === name)?.mode ?? "light";
    document.documentElement.dataset.theme = name;
    document.documentElement.dataset.mode = mode;
    applyGlass();
  };
  set();
  media.addEventListener("change", set);
  const forced = theme === "system" ? null : (THEMES.find((t) => t.id === theme)?.mode ?? null);
  void nativeTheme(forced);
  return () => media.removeEventListener("change", set);
}

/**
 * Give the app's native parts the theme's light or dark too: window title bars,
 * the menu bar popover and, on macOS, the menu bar icon's own menu. `null`
 * follows the system again.
 */
async function nativeTheme(mode: "light" | "dark" | null): Promise<void> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
  try {
    const { setTheme } = await import("@tauri-apps/api/app");
    await setTheme(mode);
  } catch {
    // Older shells without the permission keep the system's look.
  }
}

/** Glass works only in the macOS app, where the windows are see-through. */
export const glassAvailable =
  typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in window &&
  /Mac/.test(navigator.platform);

let glassShown: boolean | null = null;

/**
 * Show or hide the glass behind the page. The page marks <html> with `data-glass`, which
 * lets the sidebar and the popover see through, and the shell puts the native glass
 * (Liquid Glass on macOS 26, vibrancy before that) behind the window. High contrast
 * keeps solid colours.
 */
export function applyGlass(): void {
  if (typeof document === "undefined") return;
  const { glass } = useUi.getState();
  const on = glassAvailable && glass && document.documentElement.dataset.theme !== "contrast";
  // The page turns see-through only once the shell has put the glass behind it.
  if (on && glassShown) document.documentElement.dataset.glass = "on";
  else delete document.documentElement.dataset.glass;
  if (!glassAvailable || on === glassShown) return;
  glassShown = null;
  void (async () => {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("set_glass", { on });
      glassShown = on;
      if (on) applyGlass();
    } catch {
      // An older shell without glass keeps solid colours; the next change tries again.
      glassShown = false;
      delete document.documentElement.dataset.glass;
    }
  })();
}

// The main window and the menu bar popover are separate pages: keep their themes in step.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === "dummie.theme" && isTheme(event.newValue)) {
      useUi.setState({ theme: event.newValue });
      applyTheme(event.newValue);
    }
    if (event.key === "dummie.appIcon" && isAppIcon(event.newValue)) {
      useUi.setState({ appIcon: event.newValue });
    }
    if (event.key === "dummie.glass") {
      useUi.setState({ glass: event.newValue !== "off" });
      applyGlass();
    }
    if (event.key === "dummie.warnAt" && Number(event.newValue)) {
      useUi.setState({ warnAt: Number(event.newValue) });
    }
  });
}
