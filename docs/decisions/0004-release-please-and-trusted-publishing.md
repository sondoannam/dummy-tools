# 0004 Releases via release-please and npm trusted publishing

Date: 2026-12-14

## Status

Accepted

## Context

The original workflow published to npm on every push to `main` with a classic
npm token. npm has since revoked classic tokens, and the Phase 0 switch to
tag-triggered publishing meant nothing was released unless someone pushed a tag
by hand, which did not happen for 2.0.0.

## Decision

- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/);
  CI checks them on every pull request.
- `release.yml` runs release-please on every push to `main`. It keeps one open
  release PR that bumps `package.json` and writes `CHANGELOG.md`.
- Merging the release PR creates the `vX.Y.Z` tag and a draft GitHub Release,
  then the same workflow builds, smoke-tests and attaches the binaries, publishes
  the release, and publishes to npm. The draft keeps the install scripts on the
  previous release until the binaries are there.
- npm publishing uses trusted publishing (OIDC) with provenance. The `NPM_TOKEN`
  secret is only a fallback.

## Alternatives Considered

1. Tag-triggered publishing: works, but depends on a manual step that was missed.
2. semantic-release: publishes on every merge with no review step, and its
   config lives in more places.
3. Changesets: suits monorepos; one more file per change is overhead here.

## Consequences

Positive:

- No token to rotate. Each release is a reviewable PR, and the changelog writes itself.

Tradeoffs:

- Tags and releases made with the workflow token do not trigger other workflows,
  so publishing and binaries run inside `release.yml`.
- The release PR is opened by the workflow token, so CI does not run on it; its
  only changes are the version and the changelog.

## Follow-Up

- One-time settings: an npm trusted publisher for `release.yml`, and "Allow
  GitHub Actions to create and approve pull requests". See `PUBLISHING.md`.
