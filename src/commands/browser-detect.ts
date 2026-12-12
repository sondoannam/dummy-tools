import { Command } from "commander";

/**
 * `browser-detect` only existed to configure the Puppeteer fallback of
 * `translate`, which is gone. Kept as a hidden no-op so scripts that call it
 * keep working; remove in the next major version.
 */
export function registerBrowserDetect(program: Command): void {
  program.addCommand(
    new Command("browser-detect")
      .description("deprecated: translate no longer needs a browser")
      .action(() => {
        console.log("browser-detect is no longer needed: translate does not use a browser.");
      }),
    { hidden: true },
  );
}
