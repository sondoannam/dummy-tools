# 0007 Show which account a profile is signed in to

Date: 2026-12-15

## Status

Proposed

## Context

With several profiles, the desktop app lists names like `main` and `alt`. Users
switch profiles because an account hit its limit, so they need to see which
account each profile uses. Decision 0002 reads `.claude.json` only for the keys
the tool needs, and reads `oauthAccount` only to tell whether a login exists.

## Decision

- `accountOf` in `src/claude/setup.ts` reads two fields of `oauthAccount` in a
  profile's `.claude.json`: `emailAddress` and `organizationName`. Nothing else
  in that object is read, and `.credentials.json` stays unopened.
- The result is shown only: `claude.profiles.extra` returns it to the app. It is
  never written to the store, a backup, a log or another profile.
- A profile can also carry a label the user gives it (`label` in
  `profiles.json`), so it can be told apart without any account data.

## Alternatives Considered

1. Labels only: safe, but users must keep them true by hand after each login.
2. Ask the Claude API who is signed in: needs the token, which 0002 forbids.

## Consequences

Positive:

- The app shows "me@example.com (Org)" next to each profile with no token read.

Tradeoffs:

- The address shows on screen; screen sharing shows it too. The label can stand
  in where that matters (hiding the account is a setting for later).
- If Claude Code renames these fields, the account simply stops showing.
