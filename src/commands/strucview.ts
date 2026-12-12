import type { Command } from "commander";
import type { StrucViewCommandOptions } from "../types";

function collect(value: string, previous: string[]): string[] {
  return previous.concat([value]);
}

export function registerStrucview(program: Command): void {
  program
    .command("strucview")
    .description("print directory tree view")
    .option("-l, --level <n>", 'max depth level (or use "la" for all)', "3")
    .option("-d, --dir <path>", "directory to scan", ".")
    .option(
      "-s, --skip <name|path>",
      "directory name or path relative to --dir to skip (can be used multiple times)",
      collect,
      [],
    )
    .option("-n, --no-interactive", "disable interactive prompts for directories")
    .action(async (options: StrucViewCommandOptions) => {
      const { canPrompt, parseLevel, printTree } = await import("../strucview");

      let maxDepth: number;
      try {
        maxDepth = parseLevel(options.level);
      } catch (error) {
        console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
      }

      try {
        await printTree({
          dirPath: options.dir,
          maxDepth,
          skipDirs: options.skip,
          // Only prompt when a person can answer (not in pipes, scripts or CI)
          interactive: options.interactive && canPrompt(),
        });
      } catch (error) {
        console.error(
          `Error processing directory: ${error instanceof Error ? error.message : String(error)}`,
        );
        process.exit(1);
      }
    });
}
