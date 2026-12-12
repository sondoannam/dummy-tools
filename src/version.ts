import { readFileSync } from "node:fs";
import { join } from "node:path";

// Set at build time: tsup.config.ts for the npm build, scripts/build-binaries.mjs
// for the standalone binaries. Undefined when the source runs as is (ts-node).
declare const __DUMMIE_VERSION__: string | undefined;
declare const __DUMMIE_STANDALONE__: boolean | undefined;

/** Package version, taken from package.json so it never drifts from the release. */
export function getVersion(): string {
  if (typeof __DUMMIE_VERSION__ === "string") return __DUMMIE_VERSION__;
  const packageJsonPath = join(__dirname, "..", "package.json");
  return JSON.parse(readFileSync(packageJsonPath, "utf-8")).version;
}

/** True in the standalone binary (built with Bun), false in the npm package. */
export function isStandalone(): boolean {
  return typeof __DUMMIE_STANDALONE__ === "boolean" && __DUMMIE_STANDALONE__;
}
