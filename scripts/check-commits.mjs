#!/usr/bin/env node
// Checks that every commit in a range follows Conventional Commits, because
// release-please reads them to pick the next version and write the changelog.
//
//   node scripts/check-commits.mjs <base> <head>
//   node scripts/check-commits.mjs --message "feat: add x"
//
// Merge commits are skipped; their branches' own commits are checked.
import { execFileSync } from "node:child_process";

export const TYPES = [
  "feat",
  "fix",
  "perf",
  "refactor",
  "docs",
  "test",
  "build",
  "ci",
  "chore",
  "style",
  "revert",
  "deps",
];

const HEADER = new RegExp(`^(${TYPES.join("|")})(\\([^()]+\\))?(!)?: \\S.*$`);

/** Returns a reason the header is not conventional, or null if it is. */
export function checkHeader(header) {
  if (HEADER.test(header)) return null;
  const type = header.split(/[(!:]/)[0];
  if (!header.includes(":")) return 'missing "type: description", e.g. "fix: handle empty folders"';
  if (!TYPES.includes(type)) return `unknown type "${type}"; use one of ${TYPES.join(", ")}`;
  return 'expected "type(scope)!: description" with a space after the colon';
}

function commitsInRange(base, head) {
  const out = execFileSync("git", ["log", "--no-merges", "--format=%H%x00%s", `${base}..${head}`], {
    encoding: "utf8",
  });
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [sha, subject] = line.split("\0");
      return { sha, subject };
    });
}

function main(argv) {
  if (argv[0] === "--message") {
    const reason = checkHeader(argv.slice(1).join(" "));
    if (reason) {
      console.error(`Not a conventional commit: ${reason}`);
      return 1;
    }
    return 0;
  }
  const [base, head = "HEAD"] = argv;
  if (!base) {
    console.error("Usage: check-commits.mjs <base> [head] | --message <header>");
    return 2;
  }
  const bad = commitsInRange(base, head)
    .map((c) => ({ ...c, reason: checkHeader(c.subject) }))
    .filter((c) => c.reason);
  for (const c of bad) {
    console.error(`${c.sha.slice(0, 7)} "${c.subject}": ${c.reason}`);
  }
  if (bad.length) {
    console.error(
      "\nCommit messages decide the next release (see AGENTS.md and docs/decisions/0004-release-please-and-trusted-publishing.md).\n" +
        "Reword them with `git rebase -i`, or squash-merge with a conventional title.",
    );
    return 1;
  }
  console.log("All commit messages follow Conventional Commits.");
  return 0;
}

if (process.argv[1]?.endsWith("check-commits.mjs")) {
  process.exitCode = main(process.argv.slice(2));
}
