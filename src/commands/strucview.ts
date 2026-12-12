import type { Command } from "commander";
import type { StrucViewCommandOptions, TreeFormat } from "../types";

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
    .option("-g, --gitignore", "hide what .gitignore files ignore, and .git")
    .option("--no-gitignore", "show ignored files even if the config file turns --gitignore on")
    .option("--dirs-only", "list directories only")
    .option("--md", "wrap the tree in a markdown code fence (for prompts and READMEs)")
    .option("--json", "print the tree as JSON")
    .option("-c, --copy", "also copy the output to the clipboard")
    .addHelpText(
      "after",
      '\nDefaults for these options can be set under "strucview" in ~/.dummie/config.json.',
    )
    .action(async (options: StrucViewCommandOptions, command: Command) => {
      const { canPrompt, parseLevel, printTree } = await import("../strucview");
      const { loadConfig } = await import("../config");

      const fail = (message: string): never => {
        console.error(`Error: ${message}`);
        process.exit(1);
      };
      const errorText = (error: unknown) =>
        error instanceof Error ? error.message : String(error);

      let config: ReturnType<typeof loadConfig>["strucview"];
      try {
        config = loadConfig().strucview ?? {};
      } catch (error) {
        return fail(errorText(error));
      }
      // A flag typed on the command line wins; otherwise the config file; otherwise the default
      const fromCli = (key: string) => command.getOptionValueSource(key) === "cli";
      const pick = <T>(key: string, cli: T, fromConfig: T | undefined, fallback: T): T =>
        fromCli(key) ? cli : (fromConfig ?? fallback);

      let maxDepth = 0;
      try {
        maxDepth = parseLevel(String(pick("level", options.level, config.level, options.level)));
      } catch (error) {
        fail(errorText(error));
      }

      if (options.md && options.json) fail("use only one of --md and --json");
      const cliFormat: TreeFormat | undefined = options.json
        ? "json"
        : options.md
          ? "md"
          : undefined;
      const format = cliFormat ?? config.format ?? "text";

      let output = "";
      try {
        output = await printTree({
          dirPath: options.dir,
          maxDepth,
          skipDirs: [...(config.skip ?? []), ...options.skip],
          // Only prompt when a person can answer (not in pipes, scripts or CI)
          interactive:
            pick("interactive", options.interactive, config.interactive, true) && canPrompt(),
          gitignore: pick("gitignore", options.gitignore ?? false, config.gitignore, false),
          dirsOnly: pick("dirsOnly", options.dirsOnly ?? false, config.dirsOnly, false),
          format,
        });
      } catch (error) {
        console.error(`Error processing directory: ${errorText(error)}`);
        process.exit(1);
      }

      if (options.copy) {
        const { copyToClipboard } = await import("../clipboard");
        try {
          copyToClipboard(output);
          console.error("Copied to the clipboard.");
        } catch (error) {
          fail(`Could not copy to the clipboard: ${errorText(error)}`);
        }
      }
    });
}
