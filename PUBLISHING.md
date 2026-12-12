# Releasing dummie-tools

Releases are published to npm by GitHub Actions when a version tag is pushed.

## One-time setup

npm no longer accepts classic (automation) tokens. Pick one of these:

- **Trusted publishing (recommended, no token to rotate).** On npmjs.com, open
  the `dummie-tools` package settings and add a trusted publisher for GitHub
  Actions: user `sondoannam`, repository `dummy-tools`, workflow `publish.yml`.
  The workflow already has `id-token: write` and installs npm 11, which this needs.
  You can then delete the `NPM_TOKEN` secret.
- **Granular access token.** Create one on npmjs.com with _Read and write_
  access to the `dummie-tools` package only, _Bypass 2FA_ turned on (CI cannot
  answer a 2FA prompt) and an expiry date. Save it as the repository secret
  `NPM_TOKEN`, and renew it before it expires.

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
- **403 or 404 on publish**: with trusted publishing, check that the user,
  repository and workflow file name on npmjs.com match exactly. With a token,
  check that `NPM_TOKEN` is a granular token that has not expired, can publish
  `dummie-tools` and has _Bypass 2FA_ turned on.
