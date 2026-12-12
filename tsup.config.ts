import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    cli: "src/cli.ts",
    index: "src/index.ts",
  },
  format: ["cjs"],
  clean: true,
  dts: true,
  shims: true,
  minify: true,
  // Remove the banner since we already have the shebang in cli.ts
  sourcemap: true,
  noExternal: ["commander"],
  // No Rollup treeshake pass: it hoists the lazily imported command code
  // (and its dependencies) to the top of cli.js. esbuild already drops dead code.
  // Change the file output to fit npm package expectations
  outDir: "dist",
});
