import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Package version, read from package.json so it never drifts from the release. */
export function getVersion(): string {
  const packageJsonPath = join(__dirname, "..", "package.json");
  return JSON.parse(readFileSync(packageJsonPath, "utf-8")).version;
}
