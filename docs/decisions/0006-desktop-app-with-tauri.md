# 0006 A Tauri desktop app drives the same core as the CLI

Date: 2026-12-15

## Status

Proposed

## Context

`dummie claude` already shares one Claude Code setup across several accounts,
lists conversations of every profile and continues one in another profile. All of
it is behind a CLI, which asks a user to learn profile names, flags and the store
layout before they see any value. A desktop app with a window and a menu bar item
can show the same state at a glance: which account is which, what each one shares,
how much of its usage limit is left, and which conversation to continue where.

The core rules must not change on the way: logins are never read or copied
([0002](0002-claude-profiles-never-touch-logins.md)) and conversations are only
read, then forked by Claude Code itself
([0005](0005-continue-sessions-by-fork.md)). Those rules live in TypeScript under
`src/claude/` and are guarded by tests. The repository already compiles that code
into standalone binaries with Bun ([0003](0003-standalone-binaries-with-bun.md)).

## Decision

- The app is built with Tauri 2: a Rust shell, the system webview, and a React +
  TypeScript frontend in `desktop/`.
- The app has no logic of its own about profiles, settings or conversations. It
  bundles the `dummie` standalone binary as a Tauri sidecar and talks to it over
  `dummie rpc`, a JSON-RPC 2.0 server on stdio. The CLI and the app are two
  clients of one core.
- The Rust side only does what a webview cannot: start and supervise the sidecar,
  the menu bar (tray) item and windows, terminals (external and embedded), native
  notifications, start at login, a single running instance and updates.
- Every action the app offers on profiles, the store or conversations has a CLI
  command. Only native surfaces (tray, windows, embedded terminal) are app-only.
- The app never signs in for a user and never reads a login. Signing a profile in
  means opening a terminal that runs `claude` with that profile.
- Usage limits are read from what Claude Code itself passes to a status line
  command (`rate_limits.five_hour` and `rate_limits.seven_day`), never from an
  API called with the user's token.

## Alternatives Considered

1. Reimplement the core in Rust: faster calls and no sidecar, but every rule in
   `src/claude/` and its tests would exist twice and drift.
2. Electron: the core could run in-process, but the app would be about twice the
   size and the repository would still need a separate main process.
3. Spawn `dummie <command> --json` per action: simplest, but each call starts the
   binary again, nothing can be pushed to the app (progress, file changes, usage
   updates), and a long apply cannot report progress.
4. Swap logins in the Keychain to switch the account `claude` uses, as several
   menu bar switchers do: one active account at a time, and it breaks 0002.
5. Read usage from the endpoint Claude Code's `/usage` uses: live numbers for every
   account, but only with each account's token, which breaks 0002.

## Consequences

Positive:

- One place holds the rules; the app inherits every safety test of the CLI.
- Several accounts stay usable at the same time, each in its own terminal.
- Anything the app can do can be scripted and tested through the CLI.

Tradeoffs:

- The sidecar adds 40 to 50 MB to the app; the app is about 60 MB packed.
- Usage numbers are only as fresh as the last reply in a session of that profile.
- The app and the CLI can change the store at the same time, so writes need a lock.
  CLI 2.x knows no lock, so the store moves to a schema that 2.x reads as empty.
- The CLI and the app release from one repository, so each needs its own release
  discovery; GitHub's "latest" stays with the CLI.
- The RPC protocol becomes a contract between the sidecar and the frontend. Both
  ship in one app bundle, so it only has to match within one release.

## Follow-Up

- Execution plan: [`docs/plans/active/2026-12-15-desktop-app.md`](../plans/active/2026-12-15-desktop-app.md).
- `test/invariants.test.ts` extends to `desktop/`: no file there may name a login
  file or a Keychain item.
- Mark this record Accepted once the plan's first milestone lands.
