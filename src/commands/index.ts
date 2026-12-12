import type { Command } from "commander";
import { registerBrowserDetect } from "./browser-detect";
import { registerInfo } from "./info";
import { registerStrucview } from "./strucview";
import { registerTranslate } from "./translate";
import { registerVersionCheck } from "./version-check";

/**
 * Register every command. Command modules only declare options; the code
 * that does the work is imported inside each action, so `dummie --help`
 * and `dummie strucview` never load the translate dependencies.
 */
export function registerCommands(program: Command): void {
  registerStrucview(program);
  registerTranslate(program);
  registerInfo(program);
  registerVersionCheck(program);
  registerBrowserDetect(program);
}
