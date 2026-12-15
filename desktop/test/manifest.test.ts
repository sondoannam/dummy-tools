import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { releaseConfig } from "../scripts/release-config.mjs";
import { buildManifest, readBundles } from "../scripts/updater-manifest.mjs";

const files = [
  { name: "dummie_0.2.0_universal.app.tar.gz", signature: "mac-sig\n" },
  { name: "dummie_0.2.0_x64-setup.exe", signature: "nsis-sig" },
  { name: "dummie_0.2.0_x64_en-US.msi", signature: "msi-sig" },
  { name: "dummie_0.2.0_amd64.AppImage", signature: "appimage-sig" },
  { name: "dummie_0.2.0_amd64.deb", signature: "deb-sig" },
];

const base = {
  version: "0.2.0",
  tag: "desktop-v0.2.0",
  repo: "sondoannam/dummy-tools",
  pubDate: "2026-12-20T09:00:00.000Z",
};

describe("updater manifest", () => {
  it("points every platform at its bundle on the versioned release", () => {
    const manifest = buildManifest({ ...base, notes: "  Notes\n", files });
    expect(manifest.version).toBe("0.2.0");
    expect(manifest.notes).toBe("Notes");
    expect(manifest.pub_date).toBe(base.pubDate);
    expect(Object.keys(manifest.platforms).sort()).toEqual([
      "darwin-aarch64",
      "darwin-x86_64",
      "linux-x86_64",
      "linux-x86_64-appimage",
      "linux-x86_64-deb",
      "windows-x86_64",
      "windows-x86_64-msi",
      "windows-x86_64-nsis",
    ]);
    expect(manifest.platforms["darwin-aarch64"]).toEqual({
      url: "https://github.com/sondoannam/dummy-tools/releases/download/desktop-v0.2.0/dummie_0.2.0_universal.app.tar.gz",
      signature: "mac-sig",
    });
    expect(manifest.platforms["windows-x86_64"].signature).toBe("nsis-sig");
    expect(manifest.platforms["linux-x86_64"].signature).toBe("appimage-sig");
  });

  it("refuses a release that leaves a platform without a signed bundle", () => {
    const noLinux = files.filter((f) => !f.name.endsWith(".AppImage"));
    expect(() => buildManifest({ ...base, files: noLinux })).toThrow(/linux-x86_64/);
    const unsigned = files.map((f) => (f.name.endsWith(".msi") ? { ...f, signature: " " } : f));
    expect(() => buildManifest({ ...base, files: unsigned })).toThrow(/empty signature/);
  });

  it("refuses a tag that is not the version's", () => {
    expect(() => buildManifest({ ...base, tag: "v0.2.0", files })).toThrow(/does not match/);
    expect(() => buildManifest({ ...base, version: "next", files })).toThrow(/not a version/);
  });

  it("reads only bundles that have a signature beside them", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-manifest-"));
    try {
      fs.writeFileSync(path.join(dir, "dummie_0.2.0_amd64.deb"), "deb");
      fs.writeFileSync(path.join(dir, "dummie_0.2.0_amd64.deb.sig"), "deb-sig");
      fs.writeFileSync(path.join(dir, "dummie_0.2.0_universal.dmg"), "dmg");
      fs.writeFileSync(path.join(dir, "dummie_0.2.0_amd64.AppImage"), "no sig");
      expect(readBundles(dir)).toEqual([{ name: "dummie_0.2.0_amd64.deb", signature: "deb-sig" }]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("release settings", () => {
  it("turn on the updater with the key and the feed, and sign macOS ad hoc", () => {
    const config = releaseConfig(
      "KEY\n",
      "https://github.com/o/r/releases/download/desktop-latest/latest.json",
    ) as {
      bundle: { createUpdaterArtifacts: boolean; macOS: { signingIdentity: string } };
      plugins: { updater: { pubkey: string; endpoints: string[] } };
    };
    expect(config.bundle.createUpdaterArtifacts).toBe(true);
    expect(config.bundle.macOS.signingIdentity).toBe("-");
    expect(config.plugins.updater.pubkey).toBe("KEY");
    expect(config.plugins.updater.endpoints).toEqual([
      "https://github.com/o/r/releases/download/desktop-latest/latest.json",
    ]);
  });

  it("refuse an empty key or a feed that is not https", () => {
    expect(() => releaseConfig(" ", "https://example.com/latest.json")).toThrow(/empty/);
    expect(() => releaseConfig("KEY", "http://example.com/latest.json")).toThrow(/https/);
  });
});
