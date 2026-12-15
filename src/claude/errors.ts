/** Why a store operation was refused; the RPC server turns `code` into an error code. */
export type StoreErrorCode = "STORE_LOCKED" | "STORE_READ_ONLY" | "NOT_FOUND" | "NOT_RESTORABLE";

/** An expected refusal whose message is safe to show to the user as is. */
export class StoreError extends Error {
  constructor(
    readonly code: StoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "StoreError";
  }
}
