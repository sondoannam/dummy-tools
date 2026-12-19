# Repository Map

Start here to find where things live. Each entry points at the source of truth;
read that rather than a summary of it.

| Need                                            | Where                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| What the tool does for users                    | [`README.md`](../README.md)                                                                              |
| How agents and contributors work here           | [`AGENTS.md`](../AGENTS.md)                                                                              |
| Module layout and boundaries                    | [`docs/ARCHITECTURE.md`](ARCHITECTURE.md)                                                                |
| Why things are the way they are                 | [`docs/decisions/`](decisions/README.md)                                                                 |
| How releases happen                             | [`PUBLISHING.md`](../PUBLISHING.md), [`.github/workflows/release.yml`](../.github/workflows/release.yml) |
| How to understand a change, authority, evidence | [`docs/WORKFLOW.md`](WORKFLOW.md)                                                                        |
| Turning a rule into a check                     | [`docs/patterns/encoding-invariants.md`](patterns/encoding-invariants.md)                                |
| Plans, when someone asks for one                | [`docs/plans/`](plans/README.md)                                                                         |
| Templates for decisions and plans               | [`docs/templates/`](templates/)                                                                          |

## Commands and their evidence

| Command                                        | What it proves                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| `npm run lint`                                 | Biome format and lint rules                                        |
| `npm run typecheck`                            | TypeScript types (`tsc --noEmit`)                                  |
| `npm test`                                     | Builds `dist/`, then runs every vitest suite against the built CLI |
| `npm run check`                                | All three above, in order                                          |
| `node scripts/check-commits.mjs <base> <head>` | Commit messages in a range follow Conventional Commits             |
| `node scripts/build-binaries.mjs [targets]`    | Bun can compile the standalone binary (needs Bun)                  |
| `node scripts/smoke-binary.mjs <binary>`       | A compiled binary runs its real commands in a throwaway home       |
| `node scripts/e2e-continue.mjs [claude]`       | `continue` forks into the target profile with the real `claude`    |

## CI workflows

| Workflow       | Runs on                                                                                       | Does                                                                                                                             |
| -------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`       | push to `main`, pull requests                                                                 | lint, type-check, commit messages, tests (Linux on Node 22 and 24, Windows and macOS on 24), Node 20 smoke run, one Linux binary |
| `binaries.yml` | pull requests that touch the binary build or install scripts, manual, called by `release.yml` | builds six binaries, installs and runs each on its own OS, uploads them to a release when given a tag                            |
| `release.yml`  | push to `main`                                                                                | release-please keeps a release PR open; merging it tags, publishes to npm and attaches binaries                                  |
| `chup.yml`     | pushes and pull requests that touch `chup/` or the Snap module                                | type-checks, tests and builds the Chụp website                                                                                   |

## Not available here

- CI runs no real `claude` binary; tests use a fake one via `DUMMIE_CLAUDE_BIN`.
  `scripts/e2e-continue.mjs` runs the real one, signed out, where it is installed.
- Code signing on macOS is ad hoc only; there is no notarization.
- Pull requests test and build macOS on Intel runners, because GitHub is short of
  Apple silicon ones; pushes to `main` and releases use Apple silicon. Label a pull
  request `skip-macos` to leave macOS out of its CI run.

The harness structure is adapted from repository-harness; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
