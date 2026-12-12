#!/usr/bin/env node

// Suppress specific deprecation warnings in production
// This prevents the punycode deprecation warning from showing to end users
if (process.env.NODE_ENV !== "development") {
  // Use a direct approach to suppress only punycode warnings
  const originalProcessEmit = process.emit;
  // @ts-expect-error - This is a hack to suppress specific warnings without TypeScript errors
  process.emit = (event, warning, ...args) => {
    if (
      event === "warning" &&
      warning &&
      typeof warning === "object" &&
      "name" in warning &&
      warning.name === "DeprecationWarning" &&
      "message" in warning &&
      typeof warning.message === "string" &&
      warning.message.includes("punycode")
    ) {
      return false;
    }
    // @ts-expect-error - Pass through all other events
    return originalProcessEmit.apply(process, [event, warning, ...args]);
  };
}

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

// Global options
program.option("-d, --debug", "enable debug mode").option("-q, --quiet", "suppress output");

// Set environment variables based on global options
program.hook("preAction", (thisCommand) => {
  const opts = thisCommand.opts();
  if (opts.debug) process.env.DEBUG = "true";
  if (opts.quiet) process.env.QUIET = "true";
});

registerCommands(program);

program.parseAsync(process.argv);
