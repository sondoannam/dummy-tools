import { afterEach, describe, expect, it } from "vitest";
import { openTerminal } from "@/lib/os";
import { useUi } from "@/shell/store";

afterEach(() => {
  useUi.setState({ toasts: [], claudePath: "", terminal: "auto" });
  localStorage.clear();
});

describe("openTerminal in the browser preview", () => {
  it("leaves CLAUDE_CONFIG_DIR out for the default profile", async () => {
    await openTerminal({ profile: "main", configDir: "/home/a/.claude", isDefault: true });
    expect(useUi.getState().toasts.at(-1)?.code).toBe("claude");
  });

  it("sets CLAUDE_CONFIG_DIR and the chosen program for other profiles", async () => {
    useUi.getState().setClaudePath(" /opt/bin/claude ");
    await openTerminal({
      profile: "work",
      configDir: "/home/a/.claude-work",
      args: ["--continue"],
    });
    expect(useUi.getState().toasts.at(-1)?.code).toBe(
      "CLAUDE_CONFIG_DIR=/home/a/.claude-work /opt/bin/claude --continue",
    );
  });

  it("remembers the terminal and the program", () => {
    useUi.getState().setTerminal("iterm2");
    useUi.getState().setClaudePath("/opt/bin/claude");
    expect(localStorage.getItem("dummie.terminal")).toBe("iterm2");
    expect(localStorage.getItem("dummie.claudePath")).toBe("/opt/bin/claude");
  });
});
