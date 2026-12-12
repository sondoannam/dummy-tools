# Releasing dummie-tools

Releases are published to npm by GitHub Actions when a version tag is pushed.

## One-time setup

- Add an npm automation token as the repository secret `NPM_TOKEN`
  (the old workflow already used this name).

## Release

1. Make sure `main` is green in the CI workflow.
2. Bump the version. This updates `package.json` and creates a `vX.Y.Z` git tag:

   ```bash
   npm version patch   # bug fixes
   npm version minor   # new commands or options
   npm version major   # breaking changes
   ```

3. Push the commit and the tag:

   ```bash
   git push --follow-tags
   ```

The `Publish` workflow then checks that the tag matches `package.json`, runs the
tests and publishes with npm provenance.

## Check a build locally before releasing

```bash
npm ci
npm test          # builds, then runs vitest
npm run lint
npm pack          # inspect the tarball that would be published
```

## Troubleshooting

- **Tag does not match package.json**: the tag was created by hand. Delete it
  (`git tag -d vX.Y.Z && git push origin :refs/tags/vX.Y.Z`) and use `npm version`.
- **403 on publish**: the `NPM_TOKEN` secret is missing, expired, or not an
  automation token.
