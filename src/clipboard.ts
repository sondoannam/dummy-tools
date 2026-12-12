import { spawnSync } from "node:child_process";

export interface ClipboardCommand {
  command: string;
  args: string[];
  /** clip.exe reads UTF-16 with a byte order mark; the others read UTF-8. */
  encoding: "utf8" | "utf16le";
}

/** Clipboard programs to try, in order, for this platform. */
export function clipboardCommands(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
): ClipboardCommand[] {
  if (platform === "darwin") return [{ command: "pbcopy", args: [], encoding: "utf8" }];
  if (platform === "win32") return [{ command: "clip", args: [], encoding: "utf16le" }];
  const list: ClipboardCommand[] = [];
  if (env.WAYLAND_DISPLAY) list.push({ command: "wl-copy", args: [], encoding: "utf8" });
  list.push(
    { command: "xclip", args: ["-selection", "clipboard"], encoding: "utf8" },
    { command: "xsel", args: ["--clipboard", "--input"], encoding: "utf8" },
  );
  return list;
}

/** Copy text to the clipboard with the first program that works. */
export function copyToClipboard(text: string, candidates = clipboardCommands()): string {
  for (const c of candidates) {
    const input = c.encoding === "utf16le" ? Buffer.from(`﻿${text}`, "utf16le") : Buffer.from(text);
    const res = spawnSync(c.command, c.args, { input, timeout: 10000, windowsHide: true });
    if (!res.error && res.status === 0) return c.command;
  }
  const names = candidates.map((c) => c.command).join(", ");
  throw new Error(`No clipboard program worked (tried ${names})`);
}
