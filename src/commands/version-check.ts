import type { Command } from "commander";
import { getVersion, isStandalone } from "../version";

const REGISTRY_URL = "https://registry.npmjs.org/dummie-tools/latest";

export function registerVersionCheck(program: Command): void {
  program
    .command("version-check")
    .description("check for new version of dummie-tools")
    .action(async () => {
      const { describeError, notice } = await import("../output");
      const version = getVersion();
      try {
        notice("Checking for updates...");
        // Ask the registry directly, so the standalone binary works without npm.
        const res = await fetch(REGISTRY_URL, { signal: AbortSignal.timeout(10_000) });
        if (!res.ok) throw new Error(`registry answered ${res.status}`);
        const latest = ((await res.json()) as { version?: unknown }).version;
        if (typeof latest !== "string") throw new Error("registry gave no version");
        if (latest === version) {
          console.log(`You are using the latest version (${version}).`);
        } else {
          console.log(`Current version: ${version}`);
          console.log(`Latest version: ${latest}`);
          console.log(
            isStandalone()
              ? "To update, run the install script again (see the README)."
              : "You can update using: npm install -g dummie-tools@latest",
          );
        }
      } catch (err) {
        console.error(`Failed to check for updates: ${describeError(err)}`);
        process.exitCode = 1;
      }
    });
}
