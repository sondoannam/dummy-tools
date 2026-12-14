# 0003 Standalone binaries are built with Bun

Date: 2026-12-12

## Status

Accepted

## Context

Some users do not have Node.js. A single download per platform should work on
Linux, macOS and Windows, on x64 and arm64.

## Decision

- `bun build --compile` builds six binaries from `src/cli.ts`
  (`scripts/build-binaries.mjs`).
- The version comes from `package.json` and is injected at build time as
  `__DUMMIE_VERSION__`; `__DUMMIE_STANDALONE__` tells the program it is a binary.
  The compiled program cannot read `package.json` at run time.
- `install.sh` and `install.ps1` download from the GitHub Release, check
  `SHA256SUMS` and refuse a mismatch.
- CI installs and runs every binary on its own OS. release-please creates each
  GitHub Release as a draft; it is published, and becomes the "latest" release
  the install scripts read, only after every binary passes and is attached. A
  failed build leaves the previous release as latest.

## Alternatives Considered

1. Node single executable applications: still experimental across platforms and
   needs a build per OS.
2. `pkg`: unmaintained.

## Consequences

Positive:

- One file to download; no runtime needed.

Tradeoffs:

- Binaries are 40 to 50 MB packed. macOS binaries are signed ad hoc only.
