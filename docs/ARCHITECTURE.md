# Architecture

`dummie` is a single CommonJS bundle (`dist/cli.js`) built by tsup, plus a small
library entry (`dist/index.js`). The same source also compiles into standalone
binaries with Bun.

## Layout

```
src/
  cli.ts             entry point: builds the commander program, registers commands
  index.ts           library exports (printTree and types)
  version.ts         version and "is this a standalone binary" (build-time constants)
  config.ts          ~/.dummie/config.json, home expansion
  types.ts           shared types
  commands/          one file per command; declares options only
    index.ts         registerCommands()
    strucview.ts     -> ../strucview, ../clipboard (lazy)
    claude.ts        -> ../claude/* (lazy)
    rpc.ts           -> ../rpc/server (lazy; hidden, used by the desktop app)
    info.ts
    version-check.ts
  strucview.ts       directory tree walk and rendering (tree, markdown, json)
  clipboard.ts       platform clipboard programs
  rpc/
    protocol.ts      JSON-RPC method names, params, results and error codes
    server.ts        newline-delimited JSON-RPC 2.0 over stdio, cancellation
    modules/         app.*, claude.* methods (loaded on first use)
  claude/
    store.ts         where profiles live; schema 2 store in v2/ and its migration
    lock.ts          one writer at a time (<store>/.lock), reported when stale
    errors.ts        refusals with a code (locked, read-only, not found)
    ops.ts           capture, add, apply with manifests, status, backups, restore
    cli.ts           find and run the real `claude` binary with a profile
    sessions.ts      list saved conversations; plan `continue` (read only)
    fsutil.ts        atomic JSON writes, links and junctions
scripts/             binary build, packaging, checksums, smoke, commit check
test/                vitest suites; run against the built dist/cli.js
install.sh, install.ps1   standalone installers that verify SHA256SUMS
```

## Boundaries

- **Commands stay thin.** A file in `src/commands/` only describes options and
  imports its work module inside the action, so `dummie --help` loads almost
  nothing. See [decision 0001](decisions/0001-lazy-loaded-commands.md).
- **Profiles share settings, never logins.** `src/claude/store.ts` lists exactly
  what is linked or copied between profiles. Login files are not on any list and
  are never opened. See [decision 0002](decisions/0002-claude-profiles-never-touch-logins.md).
- **Conversations are read, never written.** `src/claude/sessions.ts` reads the
  start of transcripts to list them; Claude Code itself copies one into another
  profile with `--fork-session`. See [decision 0005](decisions/0005-continue-sessions-by-fork.md).
- **One writer, one schema.** Every change to the store holds `<store>/.lock` and
  runs on the schema 2 layout in `<store>/v2/`; CLI 2.x only sees an empty
  `profiles.json` at the old place. A store from a newer schema is read-only.
- **Every apply can be undone.** Each apply writes `manifest.json` into its backup
  with what it created and replaced; `restoreBackup` keeps the current state in a
  new backup first and removes only what is still as the apply left it.
- **The app talks to the core only through `dummie rpc`.** Errors carry a code and
  a message meant for the user; stdout carries nothing but protocol lines.
- **One version source.** `package.json` holds the version; tsup and Bun inject
  it as `__DUMMIE_VERSION__`. See [decision 0003](decisions/0003-standalone-binaries-with-bun.md).
- **Releases are automated.** Commit messages decide the next version; see
  [decision 0004](decisions/0004-release-please-and-trusted-publishing.md).
