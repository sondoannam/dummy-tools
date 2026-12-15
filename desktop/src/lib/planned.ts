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

export type {
  CellState,
  ProfileExtraView as ProfileExtra,
  SetupItemView as SetupItem,
  SetupMatrixView as SetupMatrix,
} from "@core/rpc/protocol";

/** M3: `claude.sessions.detail`. */
export interface SessionDetail {
  id: string;
  prompts: string[];
}

export interface PlannedMethods {
  "usage.list": { params: Record<string, never>; result: { usage: UsageView[] } };
  "claude.sessions.detail": { params: { profile: string; id: string }; result: SessionDetail };
}
