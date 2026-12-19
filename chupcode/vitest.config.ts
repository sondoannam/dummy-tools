import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: "@snap", replacement: path.join(here, "..", "desktop", "src", "modules", "snap") },
      { find: "@chup", replacement: path.join(here, "..", "chup", "src") },
    ],
    dedupe: ["shiki"],
  },
  test: { environment: "node", include: ["test/**/*.test.ts"], testTimeout: 20_000 },
});
