import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const here = path.dirname(new URL(import.meta.url).pathname);

// The browser preview takes its page fonts from Google Fonts; the app bundles them from
// @fontsource and works offline. Font files imported by URL (Snap embeds the mono font in
// the images it exports) are left alone, so both builds carry those few files.
const FONTS =
  "https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Mono&family=Atkinson+Hyperlegible+Next:wght@400;600;700&display=swap";

function webFonts(): Plugin {
  return {
    name: "dummie-web-fonts",
    enforce: "pre",
    resolveId(id) {
      return id.startsWith("@fontsource/") && id.endsWith(".css") ? "\0empty.css" : null;
    },
    load(id) {
      return id === "\0empty.css" ? "" : null;
    },
    transformIndexHtml: () => [
      {
        tag: "link",
        attrs: { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: "" },
        injectTo: "head",
      },
      { tag: "link", attrs: { rel: "stylesheet", href: FONTS }, injectTo: "head" },
    ],
  };
}

// `npm run dev:web` and `npm run build:web` run the UI in a browser against fixtures.
// The Tauri app loads the same build; the bridge picks Tauri when it is there.
export default defineConfig(({ mode }) => ({
  base: "./",
  clearScreen: false,
  plugins: [react(), tailwindcss(), ...(mode === "web" ? [webFonts()] : [])],
  resolve: {
    alias: {
      "@": path.join(here, "src"),
      "@core": path.join(here, "..", "src"),
    },
  },
  server: { port: 1420, strictPort: true },
  build: {
    outDir: "dist",
    target: "es2022",
    rollupOptions: {
      input: { main: path.join(here, "index.html"), tray: path.join(here, "tray.html") },
    },
  },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{ts,tsx}"],
  },
}));
