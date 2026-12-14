# 0001 Command modules load their work code lazily

Date: 2026-12-12

## Status

Accepted

## Context

`dummie` grew several unrelated commands. Before the Phase 1 refactor every
command's dependencies loaded on every run, including Puppeteer, so even
`dummie --version` was slow and the package was heavy.

## Decision

Files in `src/commands/` declare options and nothing else at the top level. They
may statically import only:

- `import type` (erased at build time),
- Node built-ins (`node:*`),
- `../version`,
- sibling command modules (`./info` and so on), so `index.ts` can register them.

The code that does the work is loaded with `await import()` inside the command's
action, so a command's dependencies load only when that command runs.

## Alternatives Considered

1. One file per command with normal imports: simple, but `--help` loads everything.
2. Separate bundles per command: faster still, but more build complexity than a
   small CLI needs.

## Consequences

Positive:

- Startup cost stays flat as commands are added.

Tradeoffs:

- Errors in a work module only show when that command runs, so each command
  needs a test that runs it.

## Follow-Up

- Enforced by `test/invariants.test.ts`.
