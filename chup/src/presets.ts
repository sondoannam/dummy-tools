import type { ThemeId } from "@snap/highlight";
import type { Frame } from "@snap/render";

/** Finished combinations of theme, background and window, for a good picture in one click. */
export interface Preset {
  id: string;
  title: string;
  theme: ThemeId;
  background: string;
  frame: Frame;
}

export const PRESETS: Preset[] = [
  { id: "dawn", title: "Dawn", theme: "tokyo-night", background: "ridge", frame: "mac" },
  { id: "karst", title: "Karst", theme: "everforest-dark", background: "karsts", frame: "mac" },
  { id: "synth", title: "Synthwave", theme: "rose-pine", background: "synthwave", frame: "mac" },
  {
    id: "lacquer",
    title: "Lacquer",
    theme: "kanagawa-wave",
    background: "lacquer",
    frame: "windows",
  },
  { id: "nebula", title: "Nebula", theme: "dracula", background: "nebula", frame: "mac" },
  { id: "glacier", title: "Glacier", theme: "one-dark-pro", background: "glacier", frame: "mac" },
  { id: "blueprint", title: "Blueprint", theme: "nord", background: "blueprint", frame: "mac" },
  { id: "paper", title: "Paper", theme: "github-light", background: "paper", frame: "none" },
];
