import type { Command } from "commander";
import type { TranslateCommandOptions } from "../types";

export function registerTranslate(program: Command): void {
  program
    .command("translate <text>")
    .description("translate text with the Google Translate web API")
    .option("-f, --from <lang>", "source language code", "en")
    .option("-t, --to <lang>", "target language code", "vi")
    .action(async (text: string, opts: TranslateCommandOptions) => {
      const { translateText } = await import("../translate");
      try {
        console.log(await translateText(text, opts.from, opts.to));
      } catch (err) {
        console.error(`Translation error: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
      }
    });
}
