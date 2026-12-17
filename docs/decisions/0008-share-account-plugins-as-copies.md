# 0008 Share the Claude account's plugins as copies

Date: 2026-12-17

## Status

Proposed

## Context

Claude Code lists the plugins that come with a claude.ai account as `name@synced`.
Capture left them out, because another account cannot install them by name, so a
user whose plugins mostly come from the account saw only a few of them in Setup.
The owner asked for every plugin of the main profile to be shareable. Their files
are on disk under the profile's `plugins/synced/`, and `claude plugin list --json`
gives each one's `installPath`. They hold no login data.

## Decision

- Capture copies the files of each enabled `@synced` plugin into
  `account-plugins/` in the store and writes a `marketplace.json` there, naming the
  marketplace `dummie-account`. The plugins are recorded as `name@dummie-account`,
  so apply adds that folder as a marketplace and installs them like any other.
- The folder is rebuilt on each capture, so it holds what the account has then.
- A profile whose own account already brings a plugin of that name is left alone:
  Setup shows it as shared and apply installs nothing for it.
- Every plugin capture leaves out is recorded with the reason (turned off, one
  project only, no marketplace source) and Setup lists them.
- Skills under `skills/synced/` still stay with each account; this record is about
  plugins only.

## Alternatives Considered

1. Keep leaving them out (as before): safe, but most of a user's plugins never
   reach the other profiles.
2. Map each plugin to a public marketplace by name: no copy, but the account's
   catalog does not say which public repository a plugin comes from.

## Consequences

Positive:

- Every enabled plugin of the captured profile can be shared.

Tradeoffs:

- The copies are frozen at capture time; capture again to pick up updates.
- A plugin the account removes stays in other profiles until removed there. Plugins of a
  local marketplace load in place from its folder, so capture keeps the files and the
  marketplace entry of a copy it no longer has, and only stops sharing it with new profiles.
- Connectors added on claude.ai cannot be shared this way: their sign-in is held by claude.ai,
  not in the profile folder. Setup only lists, per profile, which ones `claude mcp list` shows,
  so the user can connect the missing ones by hand.
