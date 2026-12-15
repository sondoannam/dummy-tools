/**
 * Methods the app's screens need that the core does not serve yet. Each one names
 * the milestone that moves it into `src/rpc/protocol.ts`. Until then only the
 * fixtures answer them, and the Tauri app shows "arrives in a later version".
 * Every method the screens use is served by the core now.
 */

export type {
  CellState,
  ProfileExtraView as ProfileExtra,
  SetupItemView as SetupItem,
  SetupMatrixView as SetupMatrix,
  UsageView,
  UsageWindow,
} from "@core/rpc/protocol";

// biome-ignore lint/complexity/noBannedTypes: nothing is planned right now
export type PlannedMethods = {};
