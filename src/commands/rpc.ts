import type { Command } from "commander";

/** `dummie rpc`: the desktop app's connection to the core. Not meant to be typed by hand. */
export function registerRpc(program: Command): void {
  program
    .command("rpc", { hidden: true })
    .description("serve the core over JSON-RPC 2.0 on stdin and stdout (used by the desktop app)")
    .action(async () => {
      // stdout carries only protocol lines: anything else printed goes to stderr
      const { format } = await import("node:util");
      const toStderr = (...args: unknown[]) => {
        process.stderr.write(`${format(...args)}\n`);
      };
      console.log = toStderr;
      console.info = toStderr;
      const { serve } = await import("../rpc/server");
      await serve(process.stdin, process.stdout);
    });
}
