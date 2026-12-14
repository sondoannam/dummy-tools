#!/usr/bin/env node

import { Command } from "commander";
import { registerCommands } from "./commands";
import { getVersion } from "./version";

// Exit quietly when the reader goes away (e.g. `dummie strucview | head`)
process.stdout.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EPIPE") process.exit(0);
  throw err;
});

const program = new Command();

program.configureOutput({
  writeErr: (str) => process.stderr.write(str),
  writeOut: (str) => process.stdout.write(str),
});

// Let each command own its options (so `strucview -d <dir>` is not the global -d)
program.enablePositionalOptions(true);
program.passThroughOptions(false);

program.name("dummie").description("dummie-tools CLI").version(getVersion());

// Global options, read through src/output.ts
program
  .option("-d, --debug", "show the stack trace of an error")
  .option("-q, --quiet", "hide notes on stderr (errors still show)");

program.hook("preAction", (thisCommand) => {
  const opts = thisCommand.opts();
  if (opts.debug) process.env.DUMMIE_DEBUG = "true";
  if (opts.quiet) process.env.DUMMIE_QUIET = "true";
});

registerCommands(program);

program.parseAsync(process.argv);
