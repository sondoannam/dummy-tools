import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { readJson } from "./fsutil";
import { type ProfilesFile, storePaths } from "./store";

/** What changed, so the app knows which lists to load again. */
export type ChangeArea = "store" | "profiles" | "sessions" | "usage";

export interface Watcher {
  /** Folders being watched now. */
  watching: () => string[];
  close: () => void;
}

/** Wait this long after the last event before telling the app, so a burst sends one. */
const DEBOUNCE_MS = 300;

/**
 * Watch the store, each profile's folder and its conversations, and call `onChange`
 * once per burst of changes in an area. Watching only reads: nothing is written.
 * Folders that appear later (a new profile, its first `projects/`) are picked up
 * when their parent changes.
 */
export function watchClaude(home: string, onChange: (area: ChangeArea) => void): Watcher {
  const watchers = new Map<string, fs.FSWatcher>();
  const timers = new Map<ChangeArea, NodeJS.Timeout>();
  let closed = false;

  const fire = (area: ChangeArea) => {
    if (closed) return;
    clearTimeout(timers.get(area));
    const timer = setTimeout(() => {
      timers.delete(area);
      if (!closed) onChange(area);
    }, DEBOUNCE_MS);
    timer.unref?.();
    timers.set(area, timer);
  };

  const watch = (dir: string, area: ChangeArea, recursive: boolean) => {
    if (watchers.has(dir) || !fs.existsSync(dir)) return;
    const listener = (_event: string, file: string | Buffer | null) => {
      // Usage files sit inside the store but change far more often than the rest of it
      const name = file ? String(file) : "";
      fire(area === "store" && /^usage([\\/]|$)/.test(name) ? "usage" : area);
      rescan();
    };
    let w: fs.FSWatcher;
    try {
      w = fs.watch(dir, { recursive, persistent: false }, listener);
    } catch {
      // Some systems cannot watch a tree; the folder itself still tells us something
      try {
        w = fs.watch(dir, { persistent: false }, listener);
      } catch {
        return;
      }
    }
    // A folder that goes away stops its watcher; the next rescan starts it again
    w.on("error", () => {
      w.close();
      watchers.delete(dir);
    });
    watchers.set(dir, w);
  };

  const rescan = () => {
    if (closed) return;
    const store = storePaths(home);
    watch(store.home, "store", true);
    // Read directly: loadProfiles may move an old store, and watching never writes
    let dirs = [path.join(os.homedir(), ".claude")];
    try {
      const file = readJson<ProfilesFile>(store.profiles);
      if (file?.profiles) dirs = Object.values(file.profiles).map((p) => p.dir);
    } catch {
      // a profiles.json being written reads as the last one until the next event
      dirs = [];
    }
    for (const dir of dirs) {
      watch(dir, "profiles", false);
      watch(path.join(dir, "projects"), "sessions", true);
      watch(path.join(dir, "sessions"), "sessions", false);
    }
  };

  rescan();
  return {
    watching: () => [...watchers.keys()],
    close: () => {
      closed = true;
      for (const t of timers.values()) clearTimeout(t);
      for (const w of watchers.values()) w.close();
      watchers.clear();
    },
  };
}
