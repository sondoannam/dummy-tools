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
  toasts: Toast[];
  toast: (text: string, code?: string) => void;
  dismiss: (id: number) => void;
}

function savedTheme(): Theme {
  try {
    const t = localStorage.getItem("dummie.theme");
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

let next = 1;

/** UI state only. Everything that comes from the core lives in the query cache. */
export const useUi = create<UiState>((set) => ({
  paletteOpen: false,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  theme: savedTheme(),
  setTheme: (theme) => {
    try {
      localStorage.setItem("dummie.theme", theme);
    } catch {
      // Private windows may refuse storage; the choice still holds until reload.
    }
    set({ theme });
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
