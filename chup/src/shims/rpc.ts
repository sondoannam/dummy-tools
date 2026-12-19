/** Chụp runs only in the browser; the Snap module asks this to pick its browser branch. */
export function inTauri(): boolean {
  return false;
}
