# Agent Instructions

`dummie` (npm package `dummie-tools`) is a small TypeScript CLI: a directory tree
printer (`strucview`) and a Claude Code profile manager (`claude`). It ships as an
npm package for Node 20+ and as standalone binaries built with Bun.

<!-- HARNESS:BEGIN -->
## Harness

Start with the requested outcome and use the repository as the system of record.
Find the relevant code, interfaces, commands, tests, and evidence through the
repository map in `docs/README.md`. `docs/WORKFLOW.md` describes repository
understanding, missing capabilities, authority, and trust.

- Respect the requested scope. Inspection does not authorize edits or operation.
- Prefer source references over duplicate summaries. Preserve product intent
  and rationale that code and tests do not express.
- Identify missing capabilities needed to act, observe, or verify. Report what
  is unavailable or unproven instead of inventing commands or claiming success.
- Before changing externally observable policy, establish repository authority.
  Stop at material unresolved choices; configurable defaults are not authority.
- Preserve user-owned state and use the repository's native safety and validation
  checks. Explain observed results and their limits.
- Only invoke a Harness skill when the user explicitly requests it.

Consumer repositories own their task workflow and planning. Harness provides
context and optional tools, without a task database or orchestration lifecycle.
<!-- HARNESS:END -->

## Commands

```bash
npm ci
npm run check        # lint + type-check + build + tests: run before calling work done
npm test             # builds dist/, then runs vitest
npm run lint:fix     # Biome format and lint fixes
node scripts/build-binaries.mjs                         # standalone binary for this machine (needs Bun)
node scripts/smoke-binary.mjs release/dummie-linux-x64  # on Linux x64; use the file the build printed
```

`npm test` runs against the built `dist/cli.js`, so a stale build is never tested.

## Rules this repository enforces

Each rule names its authority and the check that guards it. Change the rule in
its decision record first, then the check.

| Rule                                                         | Authority                                                            | Guarded by                                         |
| ------------------------------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------- |
| Command modules load their work code lazily (`await import`) | [0001](docs/decisions/0001-lazy-loaded-commands.md)                  | `test/invariants.test.ts`                          |
| `dummie claude` never reads, copies or prints login data     | [0002](docs/decisions/0002-claude-profiles-never-touch-logins.md)    | `test/claude.test.ts`, `test/invariants.test.ts`   |
| The version lives only in `package.json`; builds inject it   | [0003](docs/decisions/0003-standalone-binaries-with-bun.md)          | `test/cli.test.ts`, `scripts/smoke-binary.mjs`     |
| `dummie claude` never writes a conversation transcript       | [0005](docs/decisions/0005-continue-sessions-by-fork.md)             | `test/invariants.test.ts`, `test/sessions.test.ts` |
| Commits follow Conventional Commits                          | [0004](docs/decisions/0004-release-please-and-trusted-publishing.md) | `scripts/check-commits.mjs` in CI                  |

## Working in this repo

- Code style is whatever Biome says (`biome.json`); do not hand-format.
- Every behaviour change comes with a test in `test/`. Tests use temp dirs and a
  fake home (`DUMMIE_CLAUDE_HOME`, `HOME`, `USERPROFILE`); never touch the real
  `~/.claude`.
- CI runs on Linux, macOS and Windows. Use `node:path`, never hard-coded `/`, and
  remember Windows junctions and `.exe` lookups.
- Commit messages drive releases: `feat:` is a minor bump, `fix:` a patch, and
  `feat!:` or a `BREAKING CHANGE:` footer a major bump. `chore:`, `docs:`, `ci:`,
  `test:`, `refactor:` do not release on their own.
- Do not bump `version` in `package.json` or edit `CHANGELOG.md` by hand;
  release-please owns both (see `PUBLISHING.md`).
