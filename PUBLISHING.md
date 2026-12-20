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

The desktop app in `desktop/` is a second release-please package with its own
version (`desktop/package.json`, `tauri.conf.json` and `Cargo.toml` move together)
and its own tags, `desktop-vX.Y.Z`. Commits that touch only `desktop/` and
`.github/` (such as the app's own workflows) do not release the CLI, and the CLI's own commits do not release the app. While both have
changes, the one release pull request (then titled `chore: release main`) carries
both. When the app's part is merged, `desktop-release.yml` builds the macOS
universal `.dmg`, the Windows `.exe` and `.msi` and the Linux `.AppImage` and `.deb`,
each with the core built from the same commit, signs them for the updater,
attaches them to the `desktop-vX.Y.Z` release and publishes it without making it
GitHub's "latest" (that stays the CLI's, and the install scripts look for the newest
`v*` release anyway). Last, it uploads `latest.json` to the `desktop-latest`
release, which is where installed apps look for updates.

`chupcode/` (the Chụp CLI and MCP server) is a third package with its own version
and tags, `chupcode-vX.Y.Z`, and rides in the same release pull request. When its
part is merged, the `chupcode` job in `release.yml` runs its typecheck, build and
tests and publishes it to npm, with the same token rules as the CLI. Its first
release is 0.1.0.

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

3. **The desktop app's updater key** (before the first desktop release). Installed
   apps accept only updates signed with this key, so it is made once, on your own
   computer, and its private half never goes anywhere but the repository secret:

   ```bash
   cd desktop
   npm ci
   npx tauri signer generate -w ~/.tauri/dummie-updater.key
   ```

   Choose a password when asked, and keep the key file and the password somewhere
   safe (a password manager): losing either means installed apps can no longer be
   updated. Then, in the GitHub repository → Settings → Secrets and variables →
   Actions:
   - _Secrets_: `TAURI_SIGNING_PRIVATE_KEY` with the contents of
     `~/.tauri/dummie-updater.key`, and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` with
     its password.
   - _Variables_: `TAURI_UPDATER_PUBKEY` with the contents of
     `~/.tauri/dummie-updater.key.pub`.

   A desktop release stops at its first step with a clear message when these are
   missing. Pull requests that change the release build sign with a key made for
   that run and thrown away, so they never need yours.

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
- **A desktop release failed**: if a build failed, its `desktop-vX.Y.Z` release
  stays a draft and `latest.json` keeps pointing at the previous version, so
  installed apps see nothing. If only the last step (uploading `latest.json`)
  failed, the release is already public but installed apps do not see it yet.
  Either way, re-run the failed jobs of that `Release` run once the cause is fixed;
  a re-run never moves the feed back from a newer version.
- **A release was created but npm or binaries failed**: the GitHub Release stays a
  draft if the binaries failed. Fix the cause, then re-run the failed jobs of that
  `Release` run from the Actions tab. Re-running the whole
  workflow does nothing, because release-please only reports a release on the run
  that created it.
