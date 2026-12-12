import { execSync } from "node:child_process";
import type { Command } from "commander";
import { getVersion } from "../version";

export function registerVersionCheck(program: Command): void {
  program
    .command("version-check")
    .description("check for new version of dummie-tools")
    .action(() => {
      const version = getVersion();
      try {
        console.log("Checking for updates...");
        const latest = execSync("npm view dummie-tools version", { encoding: "utf8" }).trim();
        if (latest === version) {
          console.log(`You are using the latest version (${version}).`);
        } else {
          console.log(`Current version: ${version}`);
          console.log(`Latest version: ${latest}`);
          console.log("You can update using: npm install -g dummie-tools@latest");
        }
      } catch (err) {
        console.error(
          "Failed to check for updates:",
          err instanceof Error ? err.message : String(err),
        );
      }
    });
}
