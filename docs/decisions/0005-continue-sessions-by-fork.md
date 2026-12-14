# 0005 Continue a conversation in another profile by forking it

Date: 2026-12-14

## Status

Accepted

## Context

Each profile is its own Claude Code config directory, so its conversations
(`projects/`, `history.jsonl`) are its own. When one account hits its usage
limit, the work in progress is stuck in that profile: `claude --resume` in the
next profile cannot see it.

Three ways exist to make a conversation reachable from another profile:

- Claude Code can resume a transcript by its absolute path
  (`claude --resume <file>`), and `--fork-session` makes it continue in a copy
  with a new id instead of appending to the original.
- Link `projects/` and `history.jsonl` of every profile to one folder, as
  claude-swap does by default.
- Copy transcripts between profiles.

Checked against Claude Code 2.1.346 with no login (`scripts/e2e-continue.mjs`):
`claude --resume <file>` run with another profile appends to the original file
in the source profile, while `--resume <file> --fork-session` writes a copy with
a new id into the profile it runs in and leaves the original byte-for-byte.

Claude Code's documentation warns that two processes resuming the same
conversation write to one transcript and can lose messages, and that the
transcript format is internal and changes between versions.

## Decision

- `dummie claude continue` runs the real `claude` with the target profile and
  `--resume <transcript> --fork-session`. Claude Code makes the copy.
- `src/claude/sessions.ts` only reads: it lists transcripts by reading the start
  of each file for its id, folder, branch and first prompt, and never writes,
  copies, moves or deletes one.
- `--fork-session` is always passed. Without it the second account would write
  into the first account's transcript.
- Nothing about conversations is shared or linked between profiles.

## Alternatives Considered

1. Link `projects/` and `history.jsonl` into every profile: every conversation
   shows up everywhere, but two accounts can append to one transcript, auto
   memory (`projects/<p>/memory/`) is merged across accounts, and turning it on
   for a profile with history of its own needs a merge with conflict handling.
   Can be added later as an explicit option.
2. Copy transcripts ourselves: depends on the internal format and duplicates
   what `--fork-session` already does.

## Consequences

Positive:

- The original conversation is never written by a second account.
- No dependence on the transcript format beyond reading `sessionId`, `cwd`,
  `gitBranch` and the first typed prompt for the list.

Tradeoffs:

- Each continue makes a new copy; the two profiles do not stay in step.
- The first reply resends the whole conversation on the new account, and
  reasoning from the other account is not reused.

## Follow-Up

- `test/invariants.test.ts` checks that `src/claude/sessions.ts` calls no file
  system function that writes and opens files only for reading.
  `test/sessions.test.ts` checks that listing and planning leave a transcript
  byte-for-byte unchanged. `scripts/e2e-continue.mjs` checks the real `claude`
  CLI where one is installed (CI has none).
