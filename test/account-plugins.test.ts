import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { expect, it } from "vitest";
import { accountPluginNames } from "../src/claude/ops";

it("reads the account's plugin names and does not stop at a broken manifest", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-acct-"));
  try {
    const account = path.join(dir, "plugins", "synced", "org_user");
    const good = path.join(account, "a1", ".claude-plugin");
    const bad = path.join(account, "b2", ".claude-plugin");
    fs.mkdirSync(good, { recursive: true });
    fs.mkdirSync(bad, { recursive: true });
    fs.writeFileSync(path.join(good, "plugin.json"), JSON.stringify({ name: "engineering" }));
    fs.writeFileSync(path.join(bad, "plugin.json"), "{ half written");
    expect([...accountPluginNames(dir)].sort()).toEqual(["b2", "engineering"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
