import type { Command } from "commander";
import { registerClaude } from "./claude";
import { registerInfo } from "./info";
import { registerRpc } from "./rpc";
import { registerStrucview } from "./strucview";
import { registerVersionCheck } from "./version-check";

/**
 * Register every command. Command modules only declare options; the code
 * that does the work is imported inside each action, so a command's
 * dependencies load only when that command runs.
 */
export function registerCommands(program: Command): void {
  registerStrucview(program);
  registerInfo(program);
  registerVersionCheck(program);
  registerClaude(program);
  registerRpc(program);
}
