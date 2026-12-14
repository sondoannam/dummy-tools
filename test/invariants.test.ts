import * as fs from "node:fs";
import * as path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { SHARED_DIRS, SHARED_FILES } from "../src/claude/store";

const root = path.join(__dirname, "..");
const commandsDir = path.join(root, "src", "commands");

/**
 * Decision 0001: a command module may statically import only types, Node
 * built-ins, ../version and its sibling command modules. Everything else has to
 * be loaded with `await import()` inside the action.
 */
function eagerImportViolations(fileName: string, source: string): string[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true);
  const problems: string[] = [];
  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) && !ts.isExportDeclaration(stmt)) continue;
    const spec = stmt.moduleSpecifier;
    if (!spec || !ts.isStringLiteral(spec)) continue;
    const from = spec.text;
    if (isTypeOnly(stmt)) continue;
    if (from.startsWith("node:") || from === "../version" || /^\.\/[\w-]+$/.test(from)) continue;
    const { line } = sf.getLineAndCharacterOfPosition(stmt.getStart());
    problems.push(
      `${fileName}:${line + 1} imports "${from}" at load time. Command modules must load work code ` +
        `with \`await import("${from}")\` inside the action (docs/decisions/0001-lazy-loaded-commands.md).`,
    );
  }
  return problems;
}

function isTypeOnly(stmt: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(stmt)) return stmt.isTypeOnly;
  const clause = stmt.importClause;
  if (!clause) return false; // side-effect import: `import "x"`
  if (clause.isTypeOnly) return true;
  if (clause.name) return false; // default import is a value
  const bindings = clause.namedBindings;
  if (!bindings || ts.isNamespaceImport(bindings)) return false;
  return bindings.elements.length > 0 && bindings.elements.every((e) => e.isTypeOnly);
}

function sourceFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .map((f) => path.join(dir, f));
}

describe("decision 0001: lazy-loaded commands", () => {
  it("command modules import work code only inside their actions", () => {
    const problems = fs
      .readdirSync(commandsDir)
      .filter((f) => f.endsWith(".ts"))
      .flatMap((f) =>
        eagerImportViolations(
          `src/commands/${f}`,
          fs.readFileSync(path.join(commandsDir, f), "utf8"),
        ),
      );
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("the check rejects an eager import and accepts the allowed forms", () => {
    const bad = [
      'import { printTree } from "../strucview";',
      'import * as ops from "../claude/ops";',
      'import "../claude/ops";',
      'export { capture } from "../claude/ops";',
    ];
    for (const line of bad) {
      expect(eagerImportViolations("x.ts", line), line).toHaveLength(1);
    }
    const good = [
      'import type { Command } from "commander";',
      'import { type Command } from "commander";',
      'import * as fs from "node:fs";',
      'import { getVersion } from "../version";',
      'import { registerInfo } from "./info";',
      'export type { Command } from "commander";',
      'async function run() { const m = await import("../strucview"); return m; }',
    ];
    for (const line of good) {
      expect(eagerImportViolations("x.ts", line), line).toEqual([]);
    }
  });
});

describe("decision 0002: profiles never touch logins", () => {
  const loginFiles = [".credentials.json", ".claude.json"];

  it("nothing on the shared lists is a login file", () => {
    const shared: readonly string[] = [...SHARED_DIRS, ...SHARED_FILES];
    for (const name of loginFiles) {
      expect(
        shared,
        `${name} must never be shared (docs/decisions/0002-claude-profiles-never-touch-logins.md)`,
      ).not.toContain(name);
    }
  });

  it("source code only checks that .credentials.json exists", () => {
    const problems: string[] = [];
    for (const file of sourceFiles(path.join(root, "src"))) {
      const lines = fs.readFileSync(file, "utf8").split("\n");
      lines.forEach((text, i) => {
        if (
          !text.includes(".credentials.json") ||
          text.trim().startsWith("//") ||
          text.trim().startsWith("*")
        )
          return;
        if (!/\bexistsSync\(/.test(text)) {
          problems.push(
            `${path.relative(root, file)}:${i + 1} uses .credentials.json for more than an existence check ` +
              "(docs/decisions/0002-claude-profiles-never-touch-logins.md).",
          );
        }
      });
    }
    expect(problems, problems.join("\n")).toEqual([]);
  });
});

describe("decision 0004: conventional commit messages", () => {
  it("accepts conventional headers and rejects others with a reason", async () => {
    // @ts-expect-error plain ESM script without types
    const { checkHeader } = await import("../scripts/check-commits.mjs");
    for (const ok of [
      "feat: add x",
      "fix(claude): y",
      "feat!: drop z",
      "chore(deps): bump",
      "fix(a, b): c",
    ]) {
      expect(checkHeader(ok), ok).toBeNull();
    }
    for (const bad of ["Update readme", "feature: x", "fix:no space", "fix: "]) {
      expect(checkHeader(bad), bad).toEqual(expect.any(String));
    }
  });
});
