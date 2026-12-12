import { execSync } from "node:child_process";
import type { Command } from "commander";
import { getVersion, isStandalone } from "../version";

export function registerInfo(program: Command): void {
  program
    .command("info")
    .description("display system and environment information")
    .action(() => {
      console.log("dummie-tools Information:");
      console.log(`Version: ${getVersion()}`);
      console.log(`OS: ${process.platform} (${process.arch})`);
      if (isStandalone()) {
        console.log("Install: standalone binary");
        console.log(`Binary Location: ${process.execPath}`);
        return;
      }
      console.log(`Node Version: ${process.version}`);
      try {
        const npmVersion = execSync("npm --version", { encoding: "utf8" }).trim();
        console.log(`NPM Version: ${npmVersion}`);
      } catch {
        console.log("NPM Version: Not available");
      }
      console.log(`Package Location: ${__dirname}`);
    });
}
