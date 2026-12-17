import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setNavigator } from "@/lib/nav";
import { openTerminal } from "@/lib/os";
import { PtyInput, useTabs } from "@/lib/tabs";
import { useUi } from "@/shell/store";

const appTheme = vi.hoisted(() => ({ setTheme: vi.fn(async (_mode: string | null) => {}) }));
vi.mock("@tauri-apps/api/app", () => appTheme);

afterEach(() => {
  useUi.setState({ toasts: [], claudePath: "", terminal: "auto", openIn: "app" });
  useTabs.setState({ tabs: [], active: null });
  setNavigator(null);
  localStorage.clear();
});

describe("openTerminal", () => {
  it("opens a tab in the app and shows the terminals page", async () => {
    const pages: string[] = [];
    setNavigator((to) => pages.push(to));
    useUi.getState().setClaudePath("/opt/bin/claude");
    await openTerminal({ profile: "work", configDir: "/home/a/.claude-work", args: ["-c"] });
    const { tabs, active } = useTabs.getState();
    expect(tabs).toMatchObject([
      {
        profile: "work",
        configDir: "/home/a/.claude-work",
        args: ["-c"],
        claude: "/opt/bin/claude",
      },
    ]);
    expect(active).toBe(tabs[0].key);
    expect(pages).toEqual(["/terminals"]);
    expect(useUi.getState().toasts).toEqual([]);
  });

  it("uses the terminal app when asked to, whatever the setting", async () => {
    await openTerminal(
      { profile: "main", configDir: "/home/a/.claude", isDefault: true },
      { external: true },
    );
    expect(useTabs.getState().tabs).toEqual([]);
    expect(useUi.getState().toasts.at(-1)?.code).toBe("claude");
  });
});

describe("openTerminal with the terminal app in the browser preview", () => {
  beforeEach(() => useUi.getState().setOpenIn("terminal"));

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

  it("gives title bars and the menu bar the theme's light or dark", async () => {
    const { applyTheme } = await import("@/shell/store");
    const w = window as unknown as Record<string, unknown>;
    w.__TAURI_INTERNALS__ = {};
    try {
      appTheme.setTheme.mockClear();
      applyTheme("graphite");
      await vi.waitFor(() => expect(appTheme.setTheme).toHaveBeenLastCalledWith("dark"));
      applyTheme("paper");
      await vi.waitFor(() => expect(appTheme.setTheme).toHaveBeenLastCalledWith("light"));
      // The system theme hands the choice back to the system.
      applyTheme("system");
      await vi.waitFor(() => expect(appTheme.setTheme).toHaveBeenLastCalledWith(null));
    } finally {
      delete w.__TAURI_INTERNALS__;
    }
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

describe("terminal input", () => {
  it("keeps what comes before the pty starts and sends it first, in order", () => {
    const sent: [number, string][] = [];
    const input = new PtyInput((id, data) => sent.push([id, data]));
    input.write("\x1b[1;1R");
    input.write("a");
    expect(sent).toEqual([]);
    input.ready(7);
    input.write("b");
    expect(sent).toEqual([
      [7, "\x1b[1;1R"],
      [7, "a"],
      [7, "b"],
    ]);
  });

  it("sends nothing once the pty has ended", () => {
    const sent: [number, string][] = [];
    const input = new PtyInput((id, data) => sent.push([id, data]));
    input.ready(3);
    input.end();
    input.write("x");
    input.ready(4);
    expect(sent).toEqual([]);
  });
});
