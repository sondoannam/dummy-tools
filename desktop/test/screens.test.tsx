import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { useTabs } from "@/lib/tabs";
import { makeRouter } from "@/router";
import { useUi } from "@/shell/store";

beforeAll(() => {
  // jsdom has no matchMedia; the theme code asks for it.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});

afterEach(cleanup);

function show(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = makeRouter(path);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("screens against the fixtures", () => {
  it("overview shows every profile and suggests where to continue", async () => {
    show("/");
    expect(await screen.findByRole("region", { name: "Profile work" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Profile main" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Continue in side" })).toBeTruthy();
    expect(
      await screen.findByText("Fix the login redirect loop after SSO", { selector: "span" }),
    ).toBeTruthy();
  });

  it("setup shows the matrix and what Apply would change", async () => {
    show("/setup");
    expect(await screen.findByText("postgres-local")).toBeTruthy();
    const apply = await screen.findByRole("button", { name: /^Apply \d+ changes$/ });
    fireEvent.click(apply);
    expect(await screen.findByRole("button", { name: "Everything is in step" })).toBeTruthy();
  });

  it("setup explains its three steps and folds the guide away", async () => {
    localStorage.removeItem("dummie.setupHelp");
    show("/setup");
    const guide = await screen.findByRole("button", { name: "How Setup works" });
    expect(guide.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("1. Capture")).toBeTruthy();
    expect(screen.getByText(/Apply leaves it alone/)).toBeTruthy();
    fireEvent.click(guide);
    expect(guide.getAttribute("aria-expanded")).toBe("false");
    expect(localStorage.getItem("dummie.setupHelp")).toBe("closed");
  });

  it("setup shares account plugins and says which plugins it leaves out", async () => {
    show("/setup");
    expect(await screen.findByText("engineering")).toBeTruthy();
    expect(screen.getByText("from the Claude account")).toBeTruthy();
    const leftOut = await screen.findByRole("button", { name: /that are not shared/ });
    fireEvent.click(leftOut);
    expect(await screen.findByText("pyright-lsp@claude-plugins-official")).toBeTruthy();
    expect(screen.getByText("turned off in this profile")).toBeTruthy();
  });

  it("setup checks which accounts lack a claude.ai connector", async () => {
    show("/setup");
    fireEvent.click(await screen.findByRole("button", { name: "Check accounts" }));
    const table = await screen.findByRole("table", { name: /claude.ai connectors/ });
    expect(screen.getByText("2 connectors are missing across your accounts.")).toBeTruthy();
    const notion = within(table).getByRole("row", { name: /Notion/ });
    expect(within(notion).getByText("Needs sign-in")).toBeTruthy();
    expect(within(notion).getByText("Not added")).toBeTruthy();
    expect(within(table).getByText("could not check")).toBeTruthy();
  });

  it("the sidebar links carry their icons", async () => {
    show("/");
    const nav = await screen.findByRole("link", { name: /Setup/ });
    expect(nav.querySelector("svg")).toBeTruthy();
    fireEvent.mouseEnter(nav);
    fireEvent.mouseLeave(nav);
  });

  it("conversations filter by profile and search", async () => {
    show("/conversations");
    const list = await screen.findByRole("list", { name: "Conversations" });
    expect(within(list).getAllByRole("button").length).toBe(12);
    fireEvent.click(await screen.findByRole("button", { name: "side", pressed: false }));
    await waitFor(() => expect(within(list).getAllByRole("button").length).toBe(3));
    fireEvent.change(screen.getByLabelText("Search conversations"), { target: { value: "astro" } });
    await waitFor(() => expect(within(list).getAllByRole("button").length).toBe(1));
    expect(await screen.findByText("1 conversations match")).toBeTruthy();
  });

  it("continue a copy in another profile resumes the transcript by its path", async () => {
    show("/conversations");
    const list = await screen.findByRole("list", { name: "Conversations" });
    fireEvent.click(within(list).getAllByRole("button")[0]);
    const [copy] = await screen.findAllByRole("button", { name: /^Continue a copy in / });
    fireEvent.click(copy);
    await waitFor(() => expect(useTabs.getState().tabs.length).toBeGreaterThan(0));
    const args = useTabs.getState().tabs.at(-1)?.args ?? [];
    // Claude Code finds an id only in its own profile; another profile needs the file.
    expect(args[0]).toBe("--resume");
    expect(args[1]).toMatch(/\.jsonl$/);
    expect(args[2]).toBe("--fork-session");
    for (const t of useTabs.getState().tabs) useTabs.getState().close(t.key);
  });

  it("profiles can be added and removed", async () => {
    show("/profiles");
    fireEvent.click(await screen.findByRole("button", { name: "Add profile" }));
    fireEvent.change(screen.getByPlaceholderText("work"), { target: { value: "lab" } });
    fireEvent.click(screen.getByRole("button", { name: "Add profile" }));
    expect(await screen.findByText("lab")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove lab" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove lab" }));
    await waitFor(() => expect(screen.queryByText("lab")).toBeNull());
  });

  it("profiles show their account and take a label", async () => {
    show("/profiles");
    expect(await screen.findByText("you@company.example (Company)")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Change the label of side" }));
    const field = await screen.findByLabelText("Label for side");
    fireEvent.change(field, { target: { value: "Weekend" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Weekend")).toBeTruthy();
  });

  it("setup marks a cell as an own copy when sharing stops", async () => {
    show("/setup");
    await screen.findByText("sql-review");
    const cell = await screen.findByRole("button", {
      // Other tests share the fixtures and may have applied already
      name: /^sql-review in side: (Not there|Shared)/,
    });
    fireEvent.click(cell);
    expect(
      await screen.findByRole("button", { name: /^sql-review in side: Own copy/ }),
    ).toBeTruthy();
  });

  it("strucview shows a tree and its entry count", async () => {
    show("/strucview");
    expect(await screen.findByText(/entries$/)).toBeTruthy();
    expect(document.querySelector("pre")?.textContent).toContain("├── desktop");
  });

  it("strucview hands its tree to Snap, which draws it", async () => {
    const router = show("/strucview");
    await screen.findByText(/entries$/);
    fireEvent.click(screen.getByRole("button", { name: "Create image" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/snap"));
    const code = (await screen.findByRole("textbox", { name: "Code" })) as HTMLTextAreaElement;
    expect(code.value).toContain("├── desktop");
    expect((screen.getByRole("textbox", { name: "Window title" }) as HTMLInputElement).value).toBe(
      "dummy-tools",
    );
    const preview = await screen.findByRole(
      "img",
      { name: "Preview of the picture" },
      { timeout: 4000 },
    );
    expect(preview.querySelector("svg")).toBeTruthy();
  });

  it("Snap pastes a sample in the preview when the clipboard cannot be read", async () => {
    show("/snap");
    fireEvent.click(await screen.findByRole("button", { name: /Paste your clipboard/ }));
    const code = (await screen.findByRole("textbox", { name: "Code" })) as HTMLTextAreaElement;
    await waitFor(() => expect(code.value).toContain("loadConfig"));
    expect(screen.getByRole("combobox", { name: "Language" })).toHaveProperty("value", "auto");
  });

  it("Snap takes dropped text, but leaves drags inside its fields to the field", async () => {
    show("/snap");
    const code = (await screen.findByRole("textbox", { name: "Code" })) as HTMLTextAreaElement;
    const text = (value: string) => ({
      dataTransfer: { types: ["text/plain"], files: [], getData: () => value },
    });
    const area = screen.getByRole("region", { name: "Code and preview" });
    expect(fireEvent.drop(area, text("const dropped = 1;"))).toBe(false);
    await waitFor(() => expect(code.value).toBe("const dropped = 1;"));

    // A move within the editor is the textarea's own: not cancelled, not taken over.
    expect(fireEvent.dragOver(code, text("dropped"))).toBe(true);
    expect(fireEvent.drop(code, text("dropped"))).toBe(true);
    expect(code.value).toBe("const dropped = 1;");

    // An image is still taken even when it lands on the editor.
    const image = new File([new Uint8Array([137, 80, 78, 71])], "shot.png", { type: "image/png" });
    const files = { dataTransfer: { types: ["Files"], files: [image], getData: () => "" } };
    expect(fireEvent.dragOver(code, files)).toBe(false);
    expect(fireEvent.drop(code, files)).toBe(false);
    expect(code.value).toBe("const dropped = 1;");
  });

  it("usage can be recorded for a profile that does not record it yet", async () => {
    show("/usage");
    const side = await screen.findByRole("region", { name: "Usage of side" });
    fireEvent.click(within(side).getByRole("button", { name: "Record usage" }));
    expect(await within(side).findByRole("button", { name: "Stop recording" })).toBeTruthy();
    const main = screen.getByRole("region", { name: "Usage of main" });
    expect(within(main).getByText("31%")).toBeTruthy();
  });

  it("the welcome tour walks through the app and records the main profile's usage", async () => {
    show("/usage");
    const main = await screen.findByRole("region", { name: "Usage of main" });
    fireEvent.click(within(main).getByRole("button", { name: "Stop recording" }));
    await within(main).findByRole("button", { name: "Record usage" });

    act(() => useUi.getState().setWelcomeOpen(true));
    const tour = await screen.findByRole("dialog", {
      name: "Your Claude Code accounts, side by side",
    });
    fireEvent.click(within(tour).getByRole("button", { name: "Show me around" }));
    expect(await within(tour).findByText("Conversations")).toBeTruthy();
    fireEvent.click(within(tour).getByRole("button", { name: "Next" }));
    fireEvent.click(within(tour).getByRole("radio", { name: "Graphite" }));
    expect(useUi.getState().theme).toBe("graphite");
    fireEvent.click(within(tour).getByRole("button", { name: "Next" }));
    const record = await within(tour).findByRole("checkbox", {
      name: /^Record the usage of main/,
    });
    expect((record as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(tour).getByRole("button", { name: "Start using dummie" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await within(main).findByRole("button", { name: "Stop recording" })).toBeTruthy();
    expect(localStorage.getItem("dummie.welcomed")).toBe("yes");
    useUi.getState().setTheme("system");
  });

  it("the welcome tour can be skipped and shown again from Settings", async () => {
    show("/settings");
    fireEvent.click(await screen.findByRole("button", { name: "Show the welcome tour" }));
    const tour = await screen.findByRole("dialog");
    fireEvent.click(within(tour).getByRole("button", { name: "Skip" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(useUi.getState().welcomeOpen).toBe(false);
  });

  it("settings turn the login item and menu-bar-only mode on", async () => {
    show("/settings");
    const login = await screen.findByRole("checkbox", {
      name: "Start in the menu bar when I log in",
    });
    await waitFor(() => expect((login as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(login);
    await waitFor(() => expect((login as HTMLInputElement).checked).toBe(true));
    const notify = screen.getByRole("checkbox", { name: /^Notify me when a profile passes 80%/ });
    expect((notify as HTMLInputElement).checked).toBe(true);
    fireEvent.click(notify);
    expect(localStorage.getItem("dummie.notifyOn")).toBe("off");
    fireEvent.click(notify);
  });

  it("settings show a new version and install it", async () => {
    show("/settings");
    const status = await screen.findByText("dummie 0.2.0 is ready. You have 0.1.0.");
    expect(status.getAttribute("role")).toBe("status");
    expect(screen.getByText("Sample release notes for the preview.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Install and restart" }));
    expect(await screen.findByText("You have the newest version, 0.2.0.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Install and restart" })).toBeNull();
    const auto = screen.getByRole("checkbox", { name: /^Check when dummie starts/ });
    fireEvent.click(auto);
    expect(localStorage.getItem("dummie.autoUpdate")).toBe("off");
    fireEvent.click(auto);
  });

  it("the menu bar copies the line that points a shell at a profile", async () => {
    let copied = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          copied = text;
        },
      },
    });
    show("/menu-bar");
    fireEvent.click(await screen.findByRole("button", { name: "Copy the shell line for work" }));
    await waitFor(() => expect(copied).toMatch(/^export CLAUDE_CONFIG_DIR='.+work'$/));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeTruthy();
  });

  it("terminals open a tab per profile and close it again", async () => {
    show("/terminals");
    fireEvent.click(await screen.findByRole("button", { name: "work" }));
    const tab = await screen.findByRole("tab", { name: /^work: home/ });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel", { name: "work terminal" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close work: home" }));
    await waitFor(() => expect(screen.queryByRole("tab")).toBeNull());
    expect(await screen.findByText(/^Open Claude Code with a profile here/)).toBeTruthy();
  });

  it("full-height screens get a definite height through the route fade", async () => {
    // jsdom does no layout, so check the chain of classes: an h-full child of a min-h-full
    // parent collapses, which left the terminal as a thin black bar in 0.3.0.
    for (const [path, text] of [
      ["/terminals", /^Open Claude Code with a profile here/],
      ["/snap", /Snap/],
    ] as const) {
      show(path);
      await screen.findAllByText(text);
      const fade = screen.getByTestId("route-fade");
      expect(fade.className.split(" ")).toContain("h-full");
      const root = fade.firstElementChild as HTMLElement;
      expect(root.className.split(" ")).toContain("h-full");
      cleanup();
    }
  });

  it("settings picks the app icon and keeps the choice", async () => {
    localStorage.removeItem("dummie.appIcon");
    useUi.setState({ appIcon: "marker" });
    show("/settings");
    const group = await screen.findByRole("radiogroup", { name: "App icon" });
    const badge = within(group).getByRole("radio", { name: "Badge" }) as HTMLInputElement;
    expect((within(group).getByRole("radio", { name: "Marker" }) as HTMLInputElement).checked).toBe(
      true,
    );
    fireEvent.click(badge);
    expect(badge.checked).toBe(true);
    expect(useUi.getState().appIcon).toBe("badge");
    expect(localStorage.getItem("dummie.appIcon")).toBe("badge");
    useUi.setState({ appIcon: "marker" });
  });

  it("open asks which folder, with the recent ones first", async () => {
    localStorage.setItem(
      "dummie.recentFolders",
      JSON.stringify(["/Users/son/code/dummy-tools", "/Users/son/notes"]),
    );
    show("/profiles");
    const [trigger] = await screen.findAllByRole("button", { name: /^Open \w+$/ });
    fireEvent.keyDown(trigger, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    const items = within(menu)
      .getAllByRole("menuitem")
      .map((i) => i.textContent);
    expect(items).toEqual(["dummy-tools~/code/dummy-tools", "notes~/notes", "Home folder"]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: /^notes/ }));
    await waitFor(() => expect(useTabs.getState().tabs.at(-1)?.cwd).toBe("/Users/son/notes"));
    expect(JSON.parse(localStorage.getItem("dummie.recentFolders") ?? "[]")).toEqual([
      "/Users/son/notes",
      "/Users/son/code/dummy-tools",
    ]);
    localStorage.removeItem("dummie.recentFolders");
    for (const t of useTabs.getState().tabs) useTabs.getState().close(t.key);
  });

  it("usage, backups, terminals, settings and the menu bar render", async () => {
    for (const [path, text] of [
      ["/usage", "Alerts"],
      ["/backups", /^Before a restore/],
      ["/terminals", /^Open Claude Code with a profile here/],
      ["/settings", "Theme"],
      ["/menu-bar", "Open dummie"],
    ] as const) {
      show(path);
      expect(await screen.findAllByText(text)).not.toHaveLength(0);
      cleanup();
    }
  });
});
