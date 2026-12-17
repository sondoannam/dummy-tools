# Execution Plan: Dummie desktop app

Date: 2026-12-15

## Status

Active. The owner approved the plan on 2026-12-15; M0 is done and M1 is in progress.

## Outcome

A desktop app for macOS, Windows and Linux that makes `dummie claude` usable
without the command line:

- See every profile at a glance: which account it is signed in to, whether it is in
  step with the shared setup, and how much of its 5-hour and weekly limit was used.
- Choose, per profile, which parts of the setup it shares (instructions, agents,
  commands, each skill, hooks, settings, MCP servers, each plugin), preview the
  change, apply it, and undo it from a backup.
- Browse conversations of every profile and continue one in another profile with
  one click, in an external terminal or a terminal tab inside the app.
- Live in the menu bar: open Claude Code with any profile, see usage, get notified
  near a limit.
- Grow by modules: a second tool (`strucview`) ships as its own module to prove
  that adding a tool does not touch the shell.

The CLI stays a first-class product. The app is a second client of the same core
(see [decision 0006](../../decisions/0006-desktop-app-with-tauri.md)).

## Context

- Core and its boundaries: [`docs/ARCHITECTURE.md`](../../ARCHITECTURE.md),
  `src/claude/store.ts` (what is shared), `src/claude/ops.ts` (capture, plan,
  apply, status, backup), `src/claude/sessions.ts` (read-only conversation list).
- Rules the app must keep: [0002](../../decisions/0002-claude-profiles-never-touch-logins.md)
  logins are never read or copied; [0005](../../decisions/0005-continue-sessions-by-fork.md)
  conversations are only read and are forked by Claude Code.
- Standalone binaries: [0003](../../decisions/0003-standalone-binaries-with-bun.md),
  `scripts/build-binaries.mjs`, `.github/workflows/binaries.yml`.
- Releases: [0004](../../decisions/0004-release-please-and-trusted-publishing.md).
- Claude Code passes `rate_limits.five_hour` and `rate_limits.seven_day`
  (`used_percentage`, `resets_at`) to a status line command, for Pro, Max and Ultra
  subscribers, after the first reply of a session
  ([status line docs](https://code.claude.com/docs/en/statusline)).
- Tauri 2: sidecars via `bundle.externalBin` with a target-triple suffix, tray
  icons, an updater that requires signed artifacts, ad-hoc macOS signing
  ([sidecar](https://tauri.app/develop/sidecar/),
  [tray](https://tauri.app/learn/system-tray/),
  [updater](https://tauri.app/plugin/updater/),
  [macOS signing](https://tauri.app/distribute/sign/macos/)).

### Who it is for, and what already exists

People who keep more than one Claude account (personal and work, or a second
subscription) and use Claude Code. Existing menu bar switchers (claude-swap,
CCSwitcher, claude-switcher and others) swap the login stored in the Keychain so
that one account is active at a time, and read usage with each account's token.
Most are macOS only.

Dummie's position is different and should stay so:

- Every account stays signed in and usable at the same time, each in its own
  config directory. Nothing swaps or reads a login.
- The setup (skills, plugins, agents, MCP servers, settings) is shared and kept in
  step, with a choice per profile. No other tool does this.
- A conversation moves to another account by fork, so work survives a limit.
- macOS, Windows and Linux from one codebase.

The app supports accounts the user holds. It never switches accounts on its own;
the owner wants switching to stay a manual choice.

## Scope

In scope:

- Core additions in `src/` that the app needs, each also reachable from the CLI.
- `dummie rpc`: a JSON-RPC 2.0 server over stdio.
- The Tauri app in `desktop/`: main window, menu bar popover, external and
  embedded terminals, notifications, start at login, updates.
- Modules: `claude` (profiles, setup, conversations, usage) and `strucview`.
- Build, CI, packaging and release of the app next to the npm package.

Out of scope (each can become a later module or plan):

- Syncing the store between machines (git, cloud). Export and import of a store
  archive is in scope; automatic sync is not.
- A chat interface that replaces Claude Code's own terminal UI.
- Claude Desktop (the chat app) account switching. Its data is not config-dir based.
- Switching accounts automatically when a limit is reached.
- Mobile.

## Approach

### 1. Shape of the app

Two surfaces, one process, one sidecar.

**Main window** (resizable, sidebar navigation, light and dark follow the system):

```
+--------------------------------------------------------------------------+
| dummie                                         [Cmd K]  [search]   [gear] |
+-------------+------------------------------------------------------------+
| Overview    |  Profiles                                       [+ Add]    |
| Profiles    |  +---------------------+ +---------------------+           |
| Setup       |  | main    you@home.dev | | work   you@corp.dev |          |
| Sessions    |  | 5h  ###.....  31%    | | 5h  ########  92%   |          |
| Usage       |  | 7d  #####...  58%    | | 7d  ###.....  40%   |          |
| Terminals   |  | in step  [Open] [..] | | 2 changes [Apply]   |          |
| ----------- |  +---------------------+ +---------------------+           |
| strucview   |                                                            |
| ----------- |  Recent conversations                                      |
| Backups     |  fix login bug      repo-a  work  4m ago [Continue in main]|
| Settings    |  plan v3 release    repo-b  main  1h ago [Open]            |
+-------------+------------------------------------------------------------+
```

Sections:

- **Overview**: profile cards (account email, usage bars with reset times, state
  of the setup, Open button), recent conversations across profiles, and one
  suggested action when a profile is near its limit ("work is at 92% of its 5-hour
  window, resets 15:40. Continue your last conversation in main?").
- **Profiles**: add (with a folder picker or the default `~/.claude-<name>`),
  rename the label, remove (directory and login stay on disk, as the CLI does),
  sign in (opens a terminal running `claude` with that profile), set the active
  profile (see 3.7).
- **Setup**: the sharing matrix. Rows are the parts of the setup, grouped:
  Instructions (`CLAUDE.md`), Agents, Commands, Output styles, Hooks, Rules,
  Keybindings, Skills (one row per skill), Settings (base keys), MCP servers (one
  row per server), Plugins (one row per plugin and marketplace). Columns are
  profiles. A cell shows shared, local only, differs or missing; clicking toggles
  whether that profile shares that item. "Capture from <profile>" refreshes the
  store from a profile. Every change shows a preview (the `apply --dry-run` plan as
  a list of actions) before it runs, and each apply keeps a backup.
- **Sessions**: conversations of every profile, filterable by profile, project
  folder and date, searchable by first prompt. A detail pane shows the folder,
  branch, first prompts and size. Actions: Open (resume in its own profile),
  Continue in another profile (fork), Reveal file.
- **Usage**: per profile, the last seen 5-hour and weekly percentages, when each
  resets, when they were last seen, and a short history chart. Notification
  thresholds live here.
- **Terminals**: tabs, each running `claude` (or a shell) with one profile in one
  folder. The tab title shows the profile and its 5-hour usage.
- **strucview**: pick a folder, set depth and ignores, preview the tree, copy as
  text, markdown or JSON.
- **Backups**: snapshots the store kept, with restore and export or import of a
  store archive.
- **Settings**: terminal choice, start at login, show in menu bar only, update
  channel, theme, language, path to `claude` when it is not found.

A command palette (Cmd K / Ctrl K) lists every action of every module, so power
users never need the mouse.

**Menu bar popover** (left click on the tray icon; right click opens a short menu):

```
+-------------------------------------+
| dummie                        [win] |
| main   you@home.dev   5h 31%  7d 58% |
|        [Open in...]  [Continue...]  |
| work   you@corp.dev   5h 92%  7d 40% |
|        resets 15:40                 |
| ----------------------------------- |
| Last: "fix login bug" (work, 4m)    |
|   [Continue in main]                |
| ----------------------------------- |
| Open dummie      Quit               |
+-------------------------------------+
```

Account emails in both sketches appear only if decision 0007 (core 3.5) is
accepted; otherwise each profile shows its name and a label the user gives it.

With "show in menu bar only", the app hides its Dock icon on macOS and lives in
the tray on Windows and Linux. Closing the main window keeps the app running.

### 2. Architecture

```
 React frontend (desktop/src)          Rust shell (desktop/src-tauri)
 modules: claude, strucview  <--IPC-->  sidecar supervisor ----stdio----+
 command palette, router                 tray, windows, notifications   |
                                         terminals: external, PTY tabs  |
                                         updater, autostart, 1 instance |
                                                                        v
                         dummie rpc (the Bun-compiled CLI, same src/)
                         modules: claude.*, usage.*, strucview.*, app.*
                                        |
          ~/.dummie/claude (store, profiles.json, backups, usage)  profile dirs
```

- The frontend calls `rpc(method, params)`; a Tauri command forwards the request
  to the sidecar and resolves with its reply. Notifications from the sidecar
  (progress, store changed, usage updated) reach the frontend as Tauri events.
- The sidecar starts with the app and restarts on crash with backoff; its stderr
  goes to the app log.
- Rust never touches the store or a profile directory. The capabilities file
  allows the shell plugin to run only the sidecar; no fs plugin is enabled.
- The webview loads only bundled files; the CSP allows no remote origins.

### 3. Core additions (TypeScript, `src/`)

Each item lands with tests and, where it changes behaviour, a CLI command.

1. **`dummie rpc`.** `src/rpc/server.ts` reads newline-delimited JSON-RPC 2.0
   requests on stdin and writes replies and notifications on stdout. Methods are
   registered by modules in `src/rpc/modules/*.ts`, loaded lazily like commands
   (decision 0001). `app.hello` returns the protocol version and the core
   version; the frontend refuses to run against a different protocol major.
   Requests can be cancelled (`$/cancel`). Errors carry a code and a message
   that is safe to show.
2. **Protocol types.** `src/rpc/protocol.ts` holds method names, params and
   results as TypeScript types. The frontend imports them through a path alias,
   so both sides are checked by one `tsc` run per side. No schema library is
   added; the server validates params by hand at the boundary.
3. **Store lock and schema version.** Writes to the store take a lock file
   (`~/.dummie/claude/.lock`, with a stale-lock timeout), so the CLI and the app
   cannot apply at the same time. `profiles.json` keeps `version`; a newer
   version than the running core understands makes the core read-only and say so.
   The lock and the version check only bind cores that know them: CLI 2.x reads
   neither, and its `add`, `apply` and `capture` write the store's files directly.
   So the first lock-aware core moves the store to schema 2: after a backup, every
   store file (`shared/`, the settings base, `mcp.json`, `plugins.json`,
   overrides, backups and `profiles.json`) moves into `~/.dummie/claude/v2/`, and
   the old path keeps only a `profiles.json` with `profiles: {}`. A 2.x CLI then
   reads and writes only the old layout: it sees no profiles, `add` finds nothing
   to link, and `capture` writes files that a schema 2 core never reads. The
   schema 2 core treats anything that appears in the old layout as an import it
   offers, never applies it, and its errors tell the user to update the CLI. So
   only schema 2 cores (the bundled sidecar and the matching npm release) write
   the store the app uses, and the app warns when the `dummie` on PATH is older
   than its sidecar. The lock's guarantee covers lock-aware clients only. A 2.x
   CLI can still register an app-managed profile directory, fill the old layout
   with `capture` and apply it there; that is a deliberate use of an outdated
   CLI, and the app's warning is the only safeguard for it.
4. **Selective sharing.** Today every profile gets the whole store. `profiles.json`
   gains an optional `share` block per profile (by category, with per-skill,
   per-MCP-server and per-plugin exceptions). `planProfile` honours it; an item a
   profile stops sharing becomes a local copy, never a deletion. `share` blocks
   exist only in a schema 2 store, which a 2.x CLI cannot see, so it cannot undo
   them by linking the whole store again (core 3). CLI:
   `dummie claude share <profile> --skip skills/foo` and `--include`.
5. **Account label.** Show which account a profile is signed in to: read
   `oauthAccount.emailAddress` and `organizationName` from that profile's
   `.claude.json` for display only, never write or copy them. This refines
   0002, which today reads `oauthAccount` only to tell whether a login exists,
   so it needs its own decision record (0007) before code. Without it, profiles
   show their names and a user-given label.
6. **Usage bridge.** `dummie claude statusline` is a status line command: it reads
   the JSON Claude Code passes on stdin, works out the profile from
   `CLAUDE_CONFIG_DIR` (none means the default profile), writes
   `usage/<profile>.json` (percentages, reset times, when seen) atomically, and
   appends one line to `usage/<profile>.log` for history. Then it runs the user's
   own status line command, if they had one, with the same input, and prints its
   output; otherwise it prints a short default. It must finish within the status
   line's time budget and never fail the status line. Opt-in per profile; apply
   writes the `statusLine` setting and keeps the user's original in the store.
   The command path is a stable shim (`~/.dummie/bin/dummie`, `dummie.cmd` on
   Windows). On each start the app asks the core (`app.installShim`) to point it
   at the bundled sidecar, so updates never break settings and Rust writes no
   files. Claude Code runs the status line often, so the bridge has a time budget
   (target under 100 ms, measured in M4). Team and Enterprise accounts may get no
   `rate_limits`; their cards say "no usage data from Claude Code".
7. **Active profile and shell integration.** `~/.dummie/claude/active` names the
   profile that a new terminal should use. `dummie claude env --active` prints the
   export for it; an opt-in snippet in the shell profile (`eval "$(dummie claude
   env --active)"`) makes a plain `claude` in a new terminal follow the choice
   made in the app. No login is moved; only `CLAUDE_CONFIG_DIR` changes.
8. **Sessions for the app.** `listSessions` gains paging and a search filter;
   a new read-only `sessionDetail` returns the first few user prompts. Both stay
   inside `sessions.ts`, so the read-only invariant test still covers them.
9. **Restore and archives.** `restoreBackup(id)` puts a snapshot back (taking a
   backup of the current state first). Today an apply that only creates paths
   (a link or file where nothing stood) moves nothing and makes no backup, so a
   snapshot alone cannot undo it. Each apply therefore writes a manifest into its
   backup with every path it created; restore removes those paths, but only when
   each is still the link or file the apply made (a link into the store, or a file
   with the same content), and lists any it leaves. Replaced paths need no record:
   they are already in the backup. `exportStore` and `importStore` write and
   read a zip of the store; `mcp.json` may hold API keys, so export asks for
   confirmation and the archive is written with owner-only permissions.
10. **Change events.** `app.watch` starts `fs.watch` on the store, profile
    `settings.json` files, `projects/` and `usage/`, and sends debounced
    notifications so the app refreshes without polling.

### 4. The Rust shell (`desktop/src-tauri`)

- `sidecar.rs`: spawns `dummie rpc`, matches replies to requests by id, forwards
  notifications as events, restarts on exit.
- `env.rs`: an app started from the Finder or the Start menu does not get the
  user's shell `PATH`, so `claude` may not be found. At start, resolve the login
  shell's environment once (`$SHELL -ilc env` on macOS and Linux) and pass it to
  the sidecar and to terminals. Settings can name the `claude` binary directly.
- `terminal/external.rs`: open a terminal in a folder running one command with
  `CLAUDE_CONFIG_DIR` set. macOS: Terminal, iTerm2, Ghostty, Warp, WezTerm;
  Windows: Windows Terminal, then PowerShell; Linux: `$TERMINAL`, then
  `x-terminal-emulator`, GNOME Terminal, Konsole, Alacritty, kitty. Arguments are
  passed as an argument list, never through a shell string.
- `terminal/pty.rs`: embedded tabs with `portable-pty` (the PTY layer of
  WezTerm); the frontend renders them with xterm.js. One PTY per tab, killed when
  the tab closes.
- `tray.rs`: the tray icon, left click toggles the popover window placed at the
  icon by the positioner plugin, right click shows Open, Quit. Linux trays do not
  report left clicks, so there the menu itself lists the profiles and their usage.
- Plugins: single-instance (a second launch focuses the first), autostart,
  notification, updater, window-state, positioner, opener. Nothing else.

### 5. Frontend (`desktop/src`)

- React, TypeScript, Vite; Tailwind and shadcn/ui (Radix) for accessible
  components; TanStack Query for everything that comes from the sidecar (cache,
  refetch on change events); TanStack Router for sections; a small Zustand store
  for UI state only (open tabs, palette).
- **Module registry.** A module exports `{ id, title, icon, routes, navItems,
  trayItems, commands, settingsPanel }`. The shell builds the sidebar, the
  palette, the tray popover and the settings page from the registered modules.
  Adding a tool means one module here and one RPC module in `src/rpc/modules/`.
- **One bridge.** `lib/rpc.ts` is the only place that calls Tauri. In tests and in
  `npm run dev:web`, it is replaced by a fake that returns fixtures, so the UI can
  be built and tested in a browser.
- Text goes through a message catalog from the start (English first; Vietnamese
  can follow without touching components).
- Keyboard first: every action in the palette, visible focus, no hover-only
  controls; dark and light themes with system default.

### 6. Repository layout and build

```
src/                    core and CLI (unchanged layout, plus src/rpc/)
desktop/
  package.json          workspace: React app and Tauri CLI
  src/                  frontend
    modules/claude/     profiles, setup, sessions, usage, terminals
    modules/strucview/
    shell/              layout, palette, tray popover, settings
    lib/rpc.ts
  src-tauri/            Rust shell, tauri.conf.json, capabilities/
    binaries/           sidecar binaries, built, not committed
scripts/build-sidecar.mjs   builds dummie for the host or a given target and
                            names it dummie-<target-triple>
```

- `desktop/` is its own npm project with its own lockfile, not a workspace of the
  root: the CLI's `npm ci`, CI time and Dependabot groups stay as they are. It
  imports the protocol types from `../src/rpc/protocol.ts` through a path alias.
  `files` in the root `package.json` already keeps `desktop/` out of the npm package.
- `scripts/build-sidecar.mjs` reuses `build-binaries.mjs` and renames the output to
  the triple Tauri expects. On macOS it also joins the x64 and arm64 builds into
  one universal binary with `lipo` and signs it ad hoc, so one universal app works
  on both kinds of Mac.

### 7. CI and releases

- **Pull requests**: `desktop.yml`, filtered to `desktop/**`, `src/rpc/**` and
  the sidecar script: frontend lint, typecheck and tests; `cargo fmt --check`,
  `clippy` and `cargo test`; one `tauri build --debug` on Linux. The existing
  `ci.yml` covers `src/rpc/` through `npm test`.
- **Releases**: release-please gains a second package, `desktop`, with its own
  version and tags (`desktop-v1.2.3`, so that package sets
  `include-component-in-tag`); the npm package keeps its `v2.x.y` tags. The two
  never share GitHub's "latest" release: `install.sh` and `install.ps1` download
  from `releases/latest` today, which would break the day a desktop release
  became latest. Desktop releases are published with `make_latest: false`, and
  before the first one the installers resolve the newest `v*` release themselves
  instead of trusting `latest`. A desktop
  release builds the sidecar from the same commit and bundles: macOS universal
  `.dmg` (built on the Intel runner, which is easier to get than Apple silicon),
  Windows x64 `.msi` and `.exe`, Linux x64 `.AppImage` and `.deb`. Windows and
  Linux arm64 follow when there is demand.
- **Updates**: the Tauri updater never reads GitHub's latest release, which
  belongs to the CLI. The desktop release job also uploads `latest.json` to a
  fixed pointer release, `desktop-latest`, and the updater endpoint is that
  asset's download URL. Artifacts are signed with an updater key kept as a repository secret.
- **Signing**: the owner's decision is that the app is for developers who download
  it from GitHub Releases and install it themselves, not a store or global
  release. So builds stay without paid certificates: macOS builds are signed ad
  hoc, and a first launch needs "Open Anyway" in Privacy & Security (or
  `xattr -dr com.apple.quarantine`); Windows builds are unsigned and SmartScreen
  warns once. The README's install section shows both. No Apple Developer Program
  and no Windows certificate are planned.
- **Distribution**: GitHub Releases only.

### 8. Milestones

Each milestone ends with its checks green and something the owner can try.

| #   | Milestone             | Done when                                                                                                                                                          |
| --- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M0  | Core API              | `dummie rpc` serves profiles, status, plan, apply, sessions and backups; store lock, schema 2 move and apply manifests; protocol tests spawn the built CLI.        |
| M1  | App shell             | `desktop/` builds on three OSes; sidecar supervised; PATH resolved; sidebar, palette, settings and module registry; strucview module works end to end.             |
| M2  | Profiles and setup    | Add, remove, sign in, label; capture; sharing matrix with selective sharing (core 3.4); preview and apply; backups and restore; account label if 0007 is accepted. |
| M3  | Sessions              | List, filter, search, detail; open and continue in an external terminal; change events refresh the list.                                                           |
| M4  | Usage                 | Status line bridge with the user's own status line kept; usage cards and history; threshold notifications; checked on the owner's machine with real accounts.      |
| M5  | Menu bar              | Popover, active profile and shell snippet, start at login, single instance, menu-bar-only mode.                                                                    |
| M6  | Embedded terminals    | PTY tabs per profile and folder; continue a conversation into a new tab; tabs survive window close while the app runs.                                             |
| M7  | Packaging and updates | Release component, universal macOS build, Windows and Linux bundles, updater via `desktop-latest`, CLI installers that skip desktop releases, install docs.        |

M1 ships strucview first on purpose: the second module proves the module seams
before the large claude module depends on them.

## Risks And Recovery

- **Claude Code changes its files or the status line input.** The core reads only
  named fields and already treats transcripts as internal. The status line bridge
  tolerates missing `rate_limits` and shows "no data yet". `scripts/e2e-continue.mjs`
  grows a status line check.
- **Breaking a user's status line.** The bridge always runs the original command
  and prints its output; turning usage tracking off restores the original setting
  from the store. A failure in the bridge prints the original output or nothing,
  never an error.
- **CLI and app writing the store at once.** Lock file (core 3). A lock older
  than its timeout is reported, not silently broken. CLI 2.x knows no lock, so the
  schema 2 store lives where 2.x never looks.
- **A desktop release breaking CLI installs.** Desktop releases are never
  GitHub's latest, and the installers pick the newest `v*` release.
- **App started without the shell PATH.** `env.rs` and a setting for the binary.
- **Sidecar crash.** Supervisor restarts it; requests in flight fail with a
  visible error; repeated crashes show a banner with the log path.
- **Unsigned builds warn on first launch.** The audience is developers installing
  from GitHub; the README gives the exact steps per system.
- **Apple silicon runners are scarce.** The macOS app is built on Intel as a
  universal binary; only a smoke run needs Apple silicon, and it can be re-run.
- **Scope.** Milestones are independent enough to stop after any of them with a
  working app.
- Recovery for the user: every apply keeps a backup; Backups restores one. The app
  never deletes a profile directory or a conversation. Restore also removes
  what an apply created, from the apply's manifest.

## Progress

- [x] Research: Tauri 2 sidecar, tray, updater and signing; Claude Code status line
      usage fields; existing account switchers.
- [x] Plan and decision 0006 (Proposed).
- [x] Owner review of this plan (approved 2026-12-15, GitHub Releases only).
- [ ] Decision 0007: show the account email and organization of a profile.
- [x] M0 core: store lock and `unlock`, schema 2 store in `v2/` with migration
      (links of existing profiles are pointed at the moved store), apply
      manifests, `restoreBackup`, `backups` and `restore` commands, `dummie rpc`
      with protocol tests against the built CLI, and `scripts/e2e-legacy.mjs`
      (CI job `legacy-store`) proving that 2.1.1 from npm cannot change the
      schema 2 store. The migration test with an excluded skill follows with
      selective sharing (M2).
- [x] UI prototype on sample data (published for the owner's review on 2026-12-15):
      all M1 to M6 screens and the menu bar popover, run in a browser against
      `desktop/src/lib/fixtures.ts`.
- [ ] M1 app shell: `desktop/` with the Tauri shell (sidecar supervised with
      restart and backoff, PATH from the login shell, tray and popover, external
      terminals, `strucview.tree` in the core), `scripts/build-sidecar.mjs`, and
      `desktop.yml` building and starting the app on three OSes. Waiting for CI
      and the owner's notes on the prototype.
- [ ] M2 profiles and setup: selective sharing in the core (`share` rules per
      profile, `dummie claude share`, an item a profile stops sharing becomes its
      own copy), `claude.setup.matrix` and `claude.setup.toggle`, profile labels and
      the account a profile uses (decision 0007, proposed), wired into the Setup
      and Profiles screens. Waiting for CI and review.
- [ ] M3 sessions: `claude.sessions.list` searches every word in the first
      prompt, folder, branch and id; `claude.sessions.detail` returns the first
      five typed prompts and refuses an id that is not a conversation file;
      `app.watch` (`src/claude/watch.ts`) watches the store, each profile folder,
      its `projects/` and `sessions/` and sends a debounced `changed {area}`;
      the app asks for it at start and again after the core restarts, and reloads
      the reads of that area. `usage/` joined the watch in M4. Waiting for CI
      and review.
- [ ] M4 usage: `src/claude/usage.ts` puts `dummie claude statusline` (through a
      launcher in `~/.dummie/bin`) in front of the profile's own status line, which
      still runs with the same input; it records `rate_limits` to `v2/usage/<name>.json`
      and an hourly history in `<name>.log`. `dummie claude usage [name] --on|--off`,
      `usage.list`, `usage.track`, `app.installShim`, and the `usage` area of
      `app.watch`. The status line takes about 50 ms (binary) to 90 ms (node). The
      Usage screen turns recording on and off; the warning level is saved and used by
      Overview and the menu bar. Threshold notifications move to M5 with the
      notification plugin. Still to do: check on the owner's machine with real
      accounts. Waiting for CI and review.
- [ ] M5 menu bar: closing the main window keeps the app in the tray, and Quit
      (tray menu or popover) ends it; single instance (a second launch shows the
      first); start at login through a login item that opens the app hidden;
      menu-bar-only mode (no Dock icon on macOS, no taskbar button elsewhere), kept
      in the app's own `shell.json`; the tray's tooltip lists every profile's use, the
      Linux tray menu carries those lines, and macOS can show the busiest 5-hour
      share next to the icon. The main window sends one notification per limit
      window when it passes the warning level and one when it runs out
      (`desktop/src/lib/alerts.ts`). The popover opens Claude Code with a profile and
      copies `claude.env`, the line `dummie claude env` prints. Waiting for CI and
      review.
- [ ] M6 embedded terminals: `pty.rs` runs each tab in a pseudo-terminal
      (`portable-pty`): Claude Code for the profile, then the user's shell (PowerShell
      on Windows), with output sent over a channel and `pty_write`, `pty_resize`,
      `pty_kill`; every tab ends with the app. The page draws tabs with xterm.js and
      keeps each terminal outside React, so it keeps running while other pages are
      open and while the window is closed to the menu bar. Settings choose whether
      Open and Continue use a tab or the terminal app (a tab by default); the popover
      hands its requests to the main window. Ctrl+K inside a tab goes to the shell.
      The smoke run starts a tab that echoes a word and waits for it. Waiting for CI
      and review.
- [ ] M7 packaging and updates: release-please has a second package, `desktop`
      (tags `desktop-vX.Y.Z`, versions in `package.json`, `tauri.conf.json` and
      `Cargo.toml`), and the CLI package skips commits that touch only `desktop/`.
      `desktop-release.yml` builds the universal `.dmg` (sidecar joined with `lipo`,
      signed ad hoc, hardened runtime off), the Windows `.exe` and `.msi` and the
      Linux `.AppImage` and `.deb`, starts each built app once, writes `latest.json`
      (`desktop/scripts/updater-manifest.mjs`) and `SHA256SUMS`, publishes the release
      with `--latest=false` and then uploads `latest.json` to `desktop-latest`. Pull
      requests that touch it run it with a throwaway key and publish nothing. The
      updater settings exist only in release builds (`release-config.mjs`, passed with
      `--config`), so local builds say they do not update themselves; release builds
      require the signed version in each signature. Settings show the version, check
      and install with a restart; the main window checks at start and every 12 hours
      and notifies once per version. `install.sh` and `install.ps1` take the newest
      `v*` release and fall back to `latest`. Install notes in the README; key setup in
      PUBLISHING.md. Still to do: the owner makes the updater key and adds it to the
      repository. Waiting for CI and review.
- [ ] M8 polish, after the owner used 0.2.0 on a Mac (2026-12-17), in three rounds.
      Round 1: a new app icon (a socket with three coloured cables, the profile
      cable colours); a black template image for the macOS menu bar icon, which
      macOS tints for a light or dark menu bar; the main window's title bar as a
      transparent overlay on macOS, with a drag strip at the top of each column; the
      app's native parts (title bars, popover, the icon's menu) follow the theme's
      light or dark through `setTheme` in `@tauri-apps/api/app`; a four-step welcome
      tour on first start (features, theme, recording the default profile's usage,
      checked by default), shown again from Settings (PR #36, merged). Round 2:
      `motion` for collapsibles, toasts and the screen fade, CSS keyframes on Radix
      `data-state` for dialogs and the palette, the sidebar easing when it folds (not
      while dragged); sidebar icons that move on hover, adapted from lucide-animated
      (MIT) or a small wiggle; all of it off under Reduce Motion. Setup gets a folding
      "How Setup works" guide and a key that says what Apply does to each state.
      Buttons show a spinner while their action runs: a `busy` prop, or on their own
      when the handler returns a promise, and a second press is ignored (PR #38,
      merged). Round 3: on macOS both windows are see-through
      (`tauri.macos.conf.json`, `macOSPrivateApi`) and `set_glass` puts
      tauri-plugin-liquid-glass behind them: Liquid Glass on macOS 26, vibrancy
      before. The page stays solid except the sidebar and the popover, which mix
      their colour with transparency while `data-glass` is on. A Settings switch,
      on by default; High contrast keeps solid colours. The same round shares the
      Claude account's plugins (decision 0008) and lists the plugins capture leaves
      out.

## Decisions

- 2026-12-17: Owner asked not to wait for the long app builds on each PR; PRs merge
  once tests and the commit check pass, and the release builds catch build errors.
- 2026-12-15: Tauri chosen by the owner; Electron and a Rust rewrite rejected (0006).
- 2026-12-15: Long-lived `dummie rpc` instead of one process per action: progress,
  change events and usage updates need a channel, and a 50 MB binary should start
  once.
- 2026-12-15: Usage from the status line, not from an API with the user's token;
  numbers can be stale, which the UI shows with "seen N minutes ago".
- 2026-12-15: External terminals before embedded ones: they respect the user's own
  terminal and are much smaller; the embedded tabs come in M6.
- 2026-12-15: Selective sharing belongs in the core, not the app, so the CLI and
  the app agree on what a profile shares.
- 2026-12-15: The shell starts the sidecar from Rust, so the pages get no shell
  permission at all; they reach the core only through the `rpc` command.
- 2026-12-15: One universal macOS build on the Intel runner instead of two builds.
- 2026-12-15: The app has its own version and tags; it bundles the sidecar of the
  same commit, so the protocol only has to match within one release.

### What changed after reviewing the first draft

- The first draft spawned `dummie <command> --json` per action. Rejected: no
  progress or push updates, and a process start per click.
- The first draft read the account email freely. It touches 0002, so it now waits
  for its own decision record.
- The first draft wrote the sidecar's own path into each profile's status line
  setting. That path changes with every update and install location, so the
  setting now points at a stable shim.
- The first draft had no store lock; the CLI and the app could apply at the same
  time.
- strucview moved from the last milestone to M1 to test the module seams early.
- The first draft made `desktop/` an npm workspace of the root; every CLI CI run
  would then install React and the Tauri CLI. It is now a separate project.
- The first draft let Rust write the status line shim; the core writes it now, so
  Rust still touches no files of the user.
- Linux trays ignore left clicks, so the popover cannot be the only tray surface
  there; the tray menu carries the profiles on Linux.
- Review of the plan (CodeRabbit on PR #21) found three gaps, now closed: a 2.x
  CLI ignores the lock and would undo `share` blocks (schema 2 store in its own
  folder); undo did not
  remove paths an apply created (apply manifests); and a desktop release would
  have become GitHub's latest and broken `install.sh` (separate release
  discovery).
- The first draft built two macOS apps on two runners; one universal build on the
  Intel runner avoids the Apple silicon shortage.

## Open Questions For The Owner

Defaults are taken unless the owner says otherwise.

- App name and bundle id: default "Dummie", `io.github.sondoannam.dummie`.
- Apple Developer Program: not planned. The owner wants developers to install
  from GitHub Releases themselves (2026-12-15).
- Updater signing key: the owner generates it (`tauri signer generate`) and adds it
  as a repository secret at M7; the key never leaves the owner's machine otherwise.
  Steps in PUBLISHING.md ("The desktop app's updater key").
- Account label (decision 0007): default propose it at M2.

## Validation

- Focused proof: vitest suites for the RPC server (spawned built CLI), selective
  sharing plans, the status line bridge (fixtures for every documented input
  shape, plus missing `rate_limits`), store lock; a migration test that installs
  `dummie-tools@2` from npm, migrates a store with an excluded skill, runs the 2.x
  `add` and `apply` against the existing profile, and checks that the skill stays
  local and nothing under `v2/` changed; frontend tests with the fake
  bridge; `cargo test` for the terminal command builders.
- Integration or end-to-end proof: `tauri build --debug` and a scripted launch
  on Linux in CI; `scripts/e2e-continue.mjs` extended for the status line where a
  signed-in `claude` exists (the owner's machine, not CI).
- Repository-required checks: `npm run check`, the new `desktop.yml` checks, and
  `test/invariants.test.ts` extended to `desktop/`.

## Result

Complete after implementation.
