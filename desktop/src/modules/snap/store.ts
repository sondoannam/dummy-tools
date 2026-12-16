import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { LangId, ThemeId } from "./highlight";
import { keepPhoto, type Photo, savedPhoto } from "./photo";
import type { SnapLook } from "./render";

export interface Look extends SnapLook {
  theme: ThemeId;
  /** How many pixels per 1x pixel the PNG gets. */
  scale: number;
}

/** Picture sizes people post at most, in px at 1x. */
export const SIZES = [
  { id: "auto", title: "Fit the code", size: null },
  { id: "1920x1080", title: "1920 × 1080 (16:9)", size: { w: 1920, h: 1080 } },
  { id: "1280x720", title: "1280 × 720 (16:9)", size: { w: 1280, h: 720 } },
  { id: "1080x1080", title: "1080 × 1080 (square)", size: { w: 1080, h: 1080 } },
  { id: "1080x1350", title: "1080 × 1350 (4:5 post)", size: { w: 1080, h: 1350 } },
  { id: "1200x630", title: "1200 × 630 (link card)", size: { w: 1200, h: 630 } },
] as const;

export interface Preset
  extends Omit<
    Look,
    "title" | "lineNumbers" | "fontSize" | "size" | "scale" | "photoBlur" | "photoDim"
  > {
  id: string;
  title: string;
}

export const PRESETS: Preset[] = [
  {
    id: "ridge",
    title: "Ridge",
    theme: "tokyo-night",
    background: "ridge",
    frame: "mac",
    padding: 64,
    shadow: true,
  },
  {
    id: "night-sea",
    title: "Night sea",
    theme: "nord",
    background: "night-sea",
    frame: "mac",
    padding: 64,
    shadow: true,
  },
  {
    id: "pines",
    title: "Pines",
    theme: "everforest-dark",
    background: "pines",
    frame: "mac",
    padding: 56,
    shadow: true,
  },
  {
    id: "dunes",
    title: "Dunes",
    theme: "catppuccin-latte",
    background: "dunes",
    frame: "mac",
    padding: 64,
    shadow: true,
  },
  {
    id: "aurora",
    title: "Aurora",
    theme: "catppuccin-mocha",
    background: "aurora",
    frame: "mac",
    padding: 64,
    shadow: true,
  },
  {
    id: "dusk",
    title: "Dusk",
    theme: "dracula",
    background: "dusk",
    frame: "windows",
    padding: 48,
    shadow: true,
  },
  {
    id: "paper",
    title: "Paper",
    theme: "min-light",
    background: "paper",
    frame: "none",
    padding: 40,
    shadow: false,
  },
  {
    id: "bare",
    title: "Window only",
    theme: "github-dark",
    background: "none",
    frame: "mac",
    padding: 0,
    shadow: false,
  },
];

const START: Look = {
  theme: "tokyo-night",
  background: "ridge",
  frame: "mac",
  padding: 64,
  shadow: true,
  fontSize: 15,
  lineNumbers: false,
  title: "",
  size: null,
  scale: 2,
  photoBlur: 0,
  photoDim: 0.15,
};

/** What another screen hands over, like strucview's tree. Read once, then cleared. */
export interface Handoff {
  code: string;
  lang: LangId;
  title: string;
}

interface SnapState {
  look: Look;
  saved: Preset[];
  handoff: Handoff | null;
  /** Drop shared indent and blank edges when pasting. */
  tidyPaste: boolean;
  setTidyPaste: (on: boolean) => void;
  /** Kept outside the persisted look: it can be megabytes. */
  photo: Photo | null;
  setPhoto: (p: Photo | null) => void;
  setLook: (patch: Partial<Look>) => void;
  applyPreset: (p: Preset) => void;
  savePreset: (title: string) => void;
  removePreset: (id: string) => void;
  handOff: (h: Handoff) => void;
  takeHandoff: () => Handoff | null;
}

const keys = ["theme", "background", "frame", "padding", "shadow"] as const;

/** The preset that matches the look exactly, if any. */
export function matchingPreset(look: Look, presets: Preset[]): Preset | undefined {
  return presets.find((p) => keys.every((k) => p[k] === look[k]));
}

export const useSnap = create<SnapState>()(
  persist(
    (set, get) => ({
      look: START,
      saved: [],
      handoff: null,
      tidyPaste: true,
      setTidyPaste: (tidyPaste) => set({ tidyPaste }),
      photo: savedPhoto(),
      setPhoto: (photo) => {
        keepPhoto(photo);
        set({ photo });
      },
      setLook: (patch) => set((s) => ({ look: { ...s.look, ...patch } })),
      applyPreset: (p) =>
        set((s) => ({
          look: {
            ...s.look,
            theme: p.theme,
            background: p.background,
            frame: p.frame,
            padding: p.padding,
            shadow: p.shadow,
          },
        })),
      savePreset: (title) =>
        set((s) => {
          const { look } = s;
          const preset: Preset = {
            id: `mine-${Date.now()}`,
            title,
            theme: look.theme,
            background: look.background,
            frame: look.frame,
            padding: look.padding,
            shadow: look.shadow,
          };
          return { saved: [...s.saved, preset] };
        }),
      removePreset: (id) => set((s) => ({ saved: s.saved.filter((p) => p.id !== id) })),
      handOff: (h) => set({ handoff: h }),
      takeHandoff: () => {
        const h = get().handoff;
        if (h) set({ handoff: null });
        return h;
      },
    }),
    {
      name: "dummie.snap",
      storage: createJSONStorage(() => localStorage),
      version: 1,
      partialize: (s) => ({ look: s.look, saved: s.saved, tidyPaste: s.tidyPaste }),
      // Looks saved by an older build lack newer fields; fill them from the defaults.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<SnapState, "look" | "saved" | "tidyPaste">>;
        return {
          ...current,
          saved: p.saved ?? [],
          tidyPaste: p.tidyPaste ?? true,
          look: { ...START, ...p.look },
        };
      },
      migrate: (persisted) => persisted as SnapState,
    },
  ),
);
