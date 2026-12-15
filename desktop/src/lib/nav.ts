/**
 * Lets code outside React (opening a tab, a notification) move the main window to
 * a page. The main window registers its router at start; elsewhere nothing moves.
 */
let navigate: ((to: string) => void) | null = null;

export function setNavigator(fn: ((to: string) => void) | null): void {
  navigate = fn;
}

export function goTo(to: string): void {
  navigate?.(to);
}

/** Which page this is: the main window, or the menu bar popover. */
let surface: "main" | "tray" = "main";

export function setSurface(value: "main" | "tray"): void {
  surface = value;
}

export function onSurface(): "main" | "tray" {
  return surface;
}
