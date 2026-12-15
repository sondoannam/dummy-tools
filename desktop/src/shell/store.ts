import { create } from "zustand";

export type Theme = "system" | "light" | "dark";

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
  /** The program to run for Claude Code; empty means `claude` on PATH. */
  claudePath: string;
  setClaudePath: (path: string) => void;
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
  return t === "light" || t === "dark" ? t : "system";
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
  claudePath: load("claudePath") ?? "",
  setClaudePath: (claudePath) => {
    save("claudePath", claudePath);
    set({ claudePath });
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
    const system =
      hostTheme === "dark" || hostTheme === "light" ? hostTheme === "dark" : media.matches;
    const dark = theme === "dark" || (theme === "system" && system);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  };
  set();
  media.addEventListener("change", set);
  return () => media.removeEventListener("change", set);
}
