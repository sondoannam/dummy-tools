import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { connectorsByProfile, parseConnectors } from "../src/claude/connectors";
import { storePaths } from "../src/claude/store";

const LIST = `Checking MCP server health…

claude.ai Gmail: https://gmail.mcp.claude.com/mcp (HTTP) - ✓ Connected
claude.ai Google Drive: https://drivemcp.googleapis.com/mcp/v1 (HTTP) - ! Needs authentication
claude.ai Notion: https://mcp.notion.com/mcp (HTTP) - ✗ Failed to connect
plugin:design:figma: https://mcp.figma.com/mcp (HTTP) - ✓ Connected
docs: npx -y some-docs-server - - Not checked (folder not trusted; run \`claude\` here)
`;

describe("parseConnectors", () => {
  it("keeps only claude.ai connectors and reads how each stands", () => {
    expect(parseConnectors(LIST)).toEqual([
      { name: "Gmail", state: "connected" },
      { name: "Google Drive", state: "needs-auth" },
      { name: "Notion", state: "failed" },
    ]);
  });

  it("finds nothing when the account has no connectors", () => {
    expect(
      parseConnectors("No MCP servers configured. Use `claude mcp add` to add a server.\n"),
    ).toEqual([]);
  });
});

describe("connectorsByProfile", () => {
  let home: string;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "dummie-conn-"));
    const store = storePaths(home);
    fs.mkdirSync(path.dirname(store.profiles), { recursive: true });
    fs.writeFileSync(
      store.profiles,
      JSON.stringify({
        version: 2,
        profiles: {
          main: { dir: path.join(home, ".claude"), default: true },
          work: { dir: path.join(home, ".claude-work") },
        },
      }),
    );
  });

  afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

  it("checks each profile with its own config folder and keeps going past a failure", async () => {
    const seen: (string | undefined)[] = [];
    const result = await connectorsByProfile(
      home,
      async (env) => {
        seen.push(env.CLAUDE_CONFIG_DIR);
        if (env.CLAUDE_CONFIG_DIR) throw new Error("not signed in");
        return LIST;
      },
      { CLAUDE_CONFIG_DIR: "/somewhere/else" },
    );
    expect(seen.sort()).toEqual([path.join(home, ".claude-work"), undefined].sort());
    expect(result.find((r) => r.profile === "main")?.connectors).toHaveLength(3);
    expect(result.find((r) => r.profile === "work")).toEqual({
      profile: "work",
      connectors: null,
      error: "not signed in",
    });
  });

  it("says so when Claude Code is not installed", async () => {
    const result = await connectorsByProfile(home, undefined);
    expect(result.every((r) => r.connectors === null && r.error)).toBe(true);
  });
});
