# Decisions

Each file records one accepted decision: the context, the choice and what it
costs. Add a new file from [`../templates/decision.md`](../templates/decision.md)
with the next number. To change a decision, add a new record that supersedes the
old one and mark the old one `Superseded by NNNN`; do not rewrite history.

| #                                                     | Decision                                               | Status   |
| ----------------------------------------------------- | ------------------------------------------------------ | -------- |
| [0001](0001-lazy-loaded-commands.md)                  | Command modules load their work code lazily            | Accepted |
| [0002](0002-claude-profiles-never-touch-logins.md)    | Claude profiles never read or copy login data          | Accepted |
| [0003](0003-standalone-binaries-with-bun.md)          | Standalone binaries are built with Bun                 | Accepted |
| [0004](0004-release-please-and-trusted-publishing.md) | Releases via release-please and npm trusted publishing | Accepted |
| [0005](0005-continue-sessions-by-fork.md)             | Continue a conversation in another profile by forking  | Accepted |
| [0006](0006-desktop-app-with-tauri.md)                | A Tauri desktop app drives the same core as the CLI    | Proposed |
| [0007](0007-show-the-account-a-profile-uses.md)       | Show which account a profile is signed in to           | Proposed |
| [0008](0008-share-account-plugins-as-copies.md)       | Share the Claude account's plugins as copies           | Proposed |
