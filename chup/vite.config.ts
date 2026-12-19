import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const here = path.dirname(fileURLToPath(import.meta.url));
const snap = path.join(here, "..", "desktop", "src", "modules", "snap");

// Chụp draws its pictures with the desktop app's Snap module, imported from its own folder,
// so both make the same image. That module's own imports are pointed here: its packages come
// from this app's node_modules, and the few calls into the Tauri shell meet stand-ins that
// say "not in the app", so every path takes its browser branch.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: "@snap", replacement: snap },
      { find: /^@\/lib\/rpc$/, replacement: path.join(here, "src", "shims", "rpc.ts") },
      {
        find: /^@tauri-apps\/api\/core$/,
        replacement: path.join(here, "src", "shims", "tauri.ts"),
      },
    ],
    dedupe: ["shiki", "@fontsource/atkinson-hyperlegible-mono"],
  },
  server: { port: 1430, fs: { allow: [here, snap] } },
  build: { outDir: "dist", target: "es2022", sourcemap: false },
  test: { environment: "node", include: ["test/**/*.test.ts"] },
});
