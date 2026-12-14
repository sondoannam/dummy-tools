# 0002 Claude profiles never read or copy login data

Date: 2026-12-12

## Status

Accepted

## Context

`dummie claude` shares one Claude Code setup (instructions, agents, commands,
skills, plugins, settings) across several accounts. Each account's login must
stay with its own profile. Copying a login would sign one account in as another,
and printing one would leak it.

## Decision

- `src/claude/store.ts` lists exactly what is shared (`SHARED_DIRS`,
  `SHARED_FILES`, settings keys). Anything not listed stays per profile.
- `.credentials.json` is never opened. Code may only check that it exists, to
  tell the user whether a profile is signed in.
- From `.claude.json`, only the keys the tool needs are read; account details
  there are left alone. `skills/synced/` belongs to the account and is never shared.

## Alternatives Considered

1. Copy the whole `~/.claude` folder per profile: simple, but copies logins.
2. Share everything by default and exclude logins: one missed file leaks a login.
   An allow-list fails safe instead.

## Consequences

Positive:

- A bug in sharing can at worst miss a setting; it cannot move a login.

Tradeoffs:

- New Claude Code settings files are not shared until they are added to the list.

## Follow-Up

- Behaviour tests in `test/claude.test.ts` plant a fake login and check it is not
  copied or printed. `test/invariants.test.ts` checks that the shared lists hold
  no login files and that source code only ever checks `.credentials.json` exists.
