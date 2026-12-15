/**
 * Methods the app's screens need that the core does not serve yet. Each one names
 * the milestone that moves it into `src/rpc/protocol.ts`. Until then only the
 * fixtures answer them, and the Tauri app shows "arrives in a later version".
 */

/** One limit window as Claude Code reports it to its status line. */
export interface UsageWindow {
  /** 0 to 100. */
  used: number;
  /** ISO time the window resets. */
  resets: string;
}

/** M4: `usage.list`. */
export interface UsageView {
  profile: string;
  fiveHour: UsageWindow | null;
  week: UsageWindow | null;
  /** ISO time Claude Code last reported these numbers. */
  seen: string | null;
  /** Hourly samples of the 5-hour window over the last 3 days, oldest first. */
  history: { at: string; fiveHour: number; week: number }[];
}

export type CellState = "shared" | "local" | "differs" | "missing";

export interface SetupItem {
  id: string;
  group: string;
  name: string;
  /** What the item is, in a few words. */
  note?: string;
  cells: Record<string, CellState>;
}

/** M2: `claude.setup.matrix`. */
export interface SetupMatrix {
  items: SetupItem[];
  /** When the store was last captured, and from which profile. */
  captured: { at: string; from: string } | null;
}

/** M2 (decision 0007): a label and the account a profile is signed in to. */
export interface ProfileExtra {
  name: string;
  label?: string;
  account?: string;
}

/** M3: `claude.sessions.detail`. */
export interface SessionDetail {
  id: string;
  prompts: string[];
}

export interface PlannedMethods {
  "usage.list": { params: Record<string, never>; result: { usage: UsageView[] } };
  "claude.setup.matrix": { params: Record<string, never>; result: SetupMatrix };
  "claude.setup.toggle": {
    params: { profile: string; item: string; share: boolean };
    result: SetupMatrix;
  };
  "claude.profiles.extra": { params: Record<string, never>; result: { profiles: ProfileExtra[] } };
  "claude.sessions.detail": { params: { profile: string; id: string }; result: SessionDetail };
}
