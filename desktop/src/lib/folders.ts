/** Folders Claude Code was last opened in, newest first, kept in this browser profile. */
const KEY = "dummie.recentFolders";
const MAX = 5;

export function recentFolders(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((f): f is string => typeof f === "string") : [];
  } catch {
    return [];
  }
}

export function rememberFolder(path: string): void {
  try {
    const list = [path, ...recentFolders().filter((f) => f !== path)].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // No storage: the folder is still used this once.
  }
}

/** The path as people read it: the home folder as ~. */
export function shortPath(path: string): string {
  return path.replace(/^\/Users\/[^/]+|^\/home\/[^/]+|^[A-Za-z]:\\Users\\[^\\]+/, "~");
}
