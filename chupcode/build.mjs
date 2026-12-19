// Bundles the CLI with the drawing code it shares with the Chụp site and the desktop app, and
// unpacks the mono font into plain TTF files, the format the PNG renderer reads.
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import wawoff from "wawoff2";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, "dist");
const snap = path.join(here, "..", "desktop", "src", "modules", "snap");
const chup = path.join(here, "..", "chup", "src");
const pkg = JSON.parse(await readFile(path.join(here, "package.json"), "utf8"));

await rm(dist, { recursive: true, force: true });
await mkdir(path.join(dist, "fonts"), { recursive: true });

await build({
  entryPoints: [path.join(here, "src", "cli.ts")],
  outfile: path.join(dist, "cli.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  // Packages stay outside the bundle: shiki loads each theme and language on demand, and
  // resvg brings a prebuilt binary for the machine it is installed on.
  packages: "external",
  alias: { "@snap": snap, "@chup": chup },
  define: { CHUPCODE_VERSION: JSON.stringify(pkg.version) },
  banner: { js: "#!/usr/bin/env node" },
  legalComments: "none",
  logLevel: "warning",
});

const files = path.join(here, "node_modules", "@fontsource", "atkinson-hyperlegible-mono", "files");
for (const subset of ["latin", "latin-ext"]) {
  for (const weight of [400, 700]) {
    for (const style of ["normal", "italic"]) {
      const name = `${subset}-${weight}-${style}`;
      const woff2 = await readFile(path.join(files, `atkinson-hyperlegible-mono-${name}.woff2`));
      await writeFile(path.join(dist, "fonts", `mono-${name}.ttf`), await wawoff.decompress(woff2));
    }
  }
}
await copyFile(
  path.join(here, "node_modules", "@fontsource", "atkinson-hyperlegible-mono", "LICENSE"),
  path.join(dist, "fonts", "OFL.txt"),
);
