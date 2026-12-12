import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

/** Create a temp directory with the given files (paths ending in "/" are dirs). */
export function makeTree(paths: string[]): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-"));
  for (const p of paths) {
    const full = path.join(root, p);
    if (p.endsWith("/")) {
      fs.mkdirSync(full, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, "");
    }
  }
  return root;
}

/** Symlink a directory; junctions on Windows need no admin rights. */
export function linkDir(target: string, linkPath: string): void {
  fs.symlinkSync(target, linkPath, process.platform === "win32" ? "junction" : "dir");
}
