# Releasing dummie-tools

Releases are automated with [release-please](https://github.com/googleapis/release-please).
Nobody bumps versions, writes the changelog or pushes tags by hand.

## How it works

1. Pull requests are merged into `main` with
   [Conventional Commit](https://www.conventionalcommits.org/) messages. CI checks them.
2. On every push to `main`, the `Release` workflow (`.github/workflows/release.yml`)
   runs release-please. It opens, or updates, one pull request titled
   `chore(main): release X.Y.Z` that bumps `package.json`, `package-lock.json`,
   `.release-please-manifest.json` and `CHANGELOG.md`.
3. Merging that pull request runs the workflow again. This time release-please
   tags `vX.Y.Z` and creates the GitHub Release as a draft, and the same run then:
   - builds the six binaries, installs and runs each on its own OS, attaches
     them with `SHA256SUMS` and the install scripts, and publishes the release.
     Until then the install scripts keep serving the previous release;
   - checks the tag matches `package.json`, runs the tests and publishes to npm
     with provenance.

| Commit                                         | Next version            |
| ---------------------------------------------- | ----------------------- |
| `fix: ...`                                     | patch (2.0.0 → 2.0.1)   |
| `feat: ...`                                    | minor (2.0.0 → 2.1.0)   |
| `feat!: ...` or a `BREAKING CHANGE:` footer    | major (2.0.0 → 3.0.0)   |
| `docs:`, `chore:`, `ci:`, `test:`, `refactor:` | no release on their own |

The release pull request is opened by the workflow's own token, so CI does not
run on it. That is expected: it only changes the version and the changelog, and
the code it releases already passed CI on `main`.

## One-time setup

1. **Let Actions open pull requests.** GitHub repository → Settings → Actions →
   General → Workflow permissions → tick _Allow GitHub Actions to create and
   approve pull requests_ → Save.
2. **npm trusted publishing.** On npmjs.com, open the `dummie-tools` package →
   Settings → Trusted publishing → GitHub Actions, and enter organization or user
   `sondoannam`, repository `dummy-tools`, workflow filename `release.yml`, and no
   environment. After the first release publishes this way, delete the `NPM_TOKEN`
   repository secret, and on npmjs.com you can set publishing access to
   _Require two-factor authentication and disallow tokens_.

If trusted publishing is not set up, the workflow falls back to the `NPM_TOKEN`
secret, which must then be a granular token with read and write access to
`dummie-tools` only and _Bypass 2FA_ turned on.

## Check a build locally before releasing

```bash
npm ci
npm run check     # lint, type-check, build and tests
npm pack          # inspect the tarball that would be published
```

## Troubleshooting

- **No release pull request appears**: check the `Release` run on `main`. "GitHub
  Actions is not permitted to create or approve pull requests" means step 1 of the
  setup is missing. Commits that are all `docs:`/`chore:` and the like produce no
  release.
- **403 or 404 on publish**: with trusted publishing, check that the user,
  repository and workflow file name on npmjs.com match exactly (`release.yml`).
  With a token, check that `NPM_TOKEN` is a granular token that has not expired.
- **A release was created but npm or binaries failed**: the GitHub Release stays a
  draft if the binaries failed. Fix the cause, then re-run the failed jobs of that
  `Release` run from the Actions tab. Re-running the whole
  workflow does nothing, because release-please only reports a release on the run
  that created it.
