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

describe("themes", () => {
  it("sets the palette and the light or dark mode on the page", async () => {
    const { applyTheme, THEMES } = await import("@/shell/store");
    window.matchMedia ??= ((query: string) => ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as typeof window.matchMedia;
    for (const t of THEMES.filter((t) => t.id !== "system")) {
      applyTheme(t.id);
      expect(document.documentElement.dataset.theme).toBe(t.id);
      expect(document.documentElement.dataset.mode).toBe(t.mode);
    }
    applyTheme("system");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("gives every named theme its own colours", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const css = fs.readFileSync(path.join(process.cwd(), "src", "styles.css"), "utf8");
    const { THEMES } = await import("@/shell/store");
    for (const t of THEMES.filter((t) => !["system", "light"].includes(t.id))) {
      expect(css, t.id).toContain(`:root[data-theme="${t.id}"]`);
    }
  });
});
