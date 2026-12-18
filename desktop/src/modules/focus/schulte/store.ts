import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { MODES, type Mode, median } from "./engine";

/** How a table is played. Kept between visits. */
export interface Setup {
  mode: Mode;
  size: number;
  /** A dot in the centre of the grid, to rest the eyes on. */
  fixation: boolean;
  /** The running clock above the grid. Off by default: watching it costs attention. */
  showClock: boolean;
  level: Level;
}

/**
 * How much help the table gives. Standard is the classic method: the player keeps count.
 * Easy shows what to find next and dims what is found. Easy times are kept apart, since
 * they are not comparable with standard ones.
 */
export const LEVELS = ["standard", "easy"] as const;
export type Level = (typeof LEVELS)[number];

/** A kind of table: results are compared only within one kind. */
export interface Kind {
  mode: Mode;
  size: number;
  /** Missing on records from before levels, which were all standard. */
  level?: Level;
}

export function levelOf(kind: Kind): Level {
  return kind.level ?? "standard";
}

/** One finished table. Version 1 of the record; see `exportHistory`. */
export interface Result {
  id: string;
  /** When the table was finished, ISO 8601. */
  at: string;
  mode: Mode;
  size: number;
  /** Missing on early records, which count as standard. */
  level?: Level;
  seed: number;
  durationMs: number;
  errors: number;
  /** Ms spent on each find, in the order found. */
  splits: number[];
  /** Where on the grid each find was, in reading order. */
  positions: number[];
}

/** The most results kept; the oldest go first. About 300 KB at 7 × 7. */
export const KEEP = 1000;

export const DEFAULT_SETUP: Setup = {
  mode: "classic",
  size: 5,
  fixation: true,
  showClock: false,
  level: "standard",
};

interface FocusState {
  setup: Setup;
  setSetup: (patch: Partial<Setup>) => void;
  /** Finished tables, newest last. */
  results: Result[];
  record: (result: Result) => void;
  forget: () => void;
}

/** Whether the last write to this device's storage failed, so the screens can say so. */
export const useSaving = create<{ failed: boolean }>(() => ({ failed: false }));

/**
 * localStorage that never throws on a write. A full or blocked store must not stop a table
 * from finishing: the result stays in memory and the screens say it was not kept.
 */
const deviceStorage = {
  getItem: (name: string) => localStorage.getItem(name),
  setItem: (name: string, value: string) => {
    try {
      localStorage.setItem(name, value);
      if (useSaving.getState().failed) useSaving.setState({ failed: false });
    } catch {
      useSaving.setState({ failed: true });
    }
  },
  removeItem: (name: string) => localStorage.removeItem(name),
};

export const useFocus = create<FocusState>()(
  persist(
    (set) => ({
      setup: DEFAULT_SETUP,
      setSetup: (patch) => set((s) => ({ setup: { ...s.setup, ...patch } })),
      results: [],
      record: (result) => set((s) => ({ results: [...s.results, result].slice(-KEEP) })),
      forget: () => set({ results: [] }),
    }),
    {
      name: "dummie.focus",
      version: 1,
      storage: createJSONStorage(() => deviceStorage),
      partialize: (s) => ({ setup: s.setup, results: s.results }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Pick<FocusState, "setup" | "results">>;
        const setup = readSetup(p.setup);
        return {
          ...current,
          setup,
          results: Array.isArray(p.results) ? p.results.filter(isResult).slice(-KEEP) : [],
        };
      },
    },
  ),
);

/** A stored setup, keeping only what is known and valid. */
function readSetup(stored: unknown): Setup {
  const s = (typeof stored === "object" && stored !== null ? stored : {}) as Partial<Setup>;
  const d = DEFAULT_SETUP;
  return {
    mode: MODES.includes(s.mode as Mode) ? (s.mode as Mode) : d.mode,
    size: typeof s.size === "number" ? s.size : d.size,
    fixation: typeof s.fixation === "boolean" ? s.fixation : d.fixation,
    showClock: typeof s.showClock === "boolean" ? s.showClock : d.showClock,
    level: LEVELS.includes(s.level as Level) ? (s.level as Level) : d.level,
  };
}

function isResult(value: unknown): value is Result {
  const r = value as Result;
  return (
    typeof r === "object" &&
    r !== null &&
    typeof r.id === "string" &&
    typeof r.at === "string" &&
    MODES.includes(r.mode) &&
    typeof r.size === "number" &&
    (r.level === undefined || LEVELS.includes(r.level)) &&
    typeof r.durationMs === "number" &&
    typeof r.errors === "number" &&
    Array.isArray(r.splits) &&
    Array.isArray(r.positions)
  );
}

/** Results are compared only with others of the same mode, grid size and level. */
export function configKey(kind: Kind): string {
  return `${kind.mode}:${kind.size}:${levelOf(kind)}`;
}

export function sameConfig(results: readonly Result[], kind: Kind): Result[] {
  const key = configKey(kind);
  return results.filter((r) => configKey(r) === key);
}

export interface Standing {
  best: number | null;
  /** Median of the last ten before this one. */
  recent: number | null;
  count: number;
}

/** The player's own marks for one kind of table, leaving out `except`. */
export function standing(results: readonly Result[], kind: Kind, except?: string): Standing {
  const same = sameConfig(results, kind).filter((r) => r.id !== except);
  const times = same.map((r) => r.durationMs);
  return {
    best: times.length ? Math.min(...times) : null,
    recent: median(times.slice(-10)),
    count: same.length,
  };
}

function day(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

/**
 * Days in a row, in local time, with at least one table, counting back from today, or
 * from yesterday when there is none today yet.
 */
export function streak(results: readonly Result[], now: Date = new Date()): number {
  const days = new Set(results.map((r) => day(new Date(r.at))));
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(day(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (days.has(day(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export function tablesToday(results: readonly Result[], now: Date = new Date()): number {
  const today = day(now);
  return results.filter((r) => day(new Date(r.at)) === today).length;
}

/** Every result as JSON, with a version, for keeping or moving elsewhere. */
export function exportHistory(results: readonly Result[]): string {
  return JSON.stringify({ app: "dummie", kind: "schulte-results", version: 1, results }, null, 2);
}
