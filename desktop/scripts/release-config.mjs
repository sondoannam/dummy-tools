#!/usr/bin/env node
// Prints the settings a release build adds to tauri.conf.json (passed to
// `tauri build --config`): ad hoc signing on macOS, and the updater with its
// public key and feed. Local and pull request builds go without them, so the
// app there says that it does not update itself.
//
//   node scripts/release-config.mjs <public key file> <latest.json URL>

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * @param {string} pubkey Content of the key's .pub file from `tauri signer generate`.
 * @param {string} feed Where latest.json is published.
 */
export function releaseConfig(pubkey, feed) {
  const key = pubkey.trim();
  if (!key) throw new Error("The updater's public key is empty");
  if (!feed.startsWith("https://")) throw new Error(`The update feed must be https: ${feed}`);
  return {
    bundle: {
      createUpdaterArtifacts: true,
      macOS: {
        // No paid certificate: signed ad hoc, so a first launch needs "Open Anyway".
        signingIdentity: "-",
        // The hardened runtime only matters for notarization, which ad hoc builds skip;
        // without it the bundled core keeps the JIT it needs.
        hardenedRuntime: false,
      },
    },
    plugins: {
      updater: {
        pubkey: key,
        endpoints: [feed],
        // Every release is signed by a CLI that writes the version into the
        // signature, so an old signed bundle cannot be offered as a newer one.
        requireSignedVersion: true,
        windows: { installMode: "passive" },
      },
    },
  };
}

const [keyFile, feed] = process.argv.slice(2);
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const config = releaseConfig(fs.readFileSync(keyFile, "utf8"), feed ?? "");
    process.stdout.write(`${JSON.stringify(config, null, 2)}\n`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
