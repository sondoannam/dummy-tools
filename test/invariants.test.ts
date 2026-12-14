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
  if (ts.isExportDeclaration(stmt)) {
    if (stmt.isTypeOnly) return true;
    const clause = stmt.exportClause;
    // `export * from "x"` and `export * as ns from "x"` load the module
    if (!clause || !ts.isNamedExports(clause)) return false;
    return clause.elements.length > 0 && clause.elements.every((e) => e.isTypeOnly);
  }
  const clause = stmt.importClause;
  if (!clause) return false; // side-effect import: `import "x"`
  if (clause.isTypeOnly) return true;
  if (clause.name) return false; // default import is a value
  const bindings = clause.namedBindings;
  if (!bindings || ts.isNamespaceImport(bindings)) return false;
  return bindings.elements.length > 0 && bindings.elements.every((e) => e.isTypeOnly);
}

/**
 * Decision 0002: every mention of `.credentials.json` in code must sit inside
 * an `existsSync(...)` call, possibly through path helpers such as `path.join`.
 * Comments are not code and are ignored.
 */
function credentialUses(fileName: string, source: string): string[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true);
  const problems: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) && node.text.includes(".credentials.json")) {
      if (!insideExistsCheck(node)) {
        const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
        problems.push(
          `${fileName}:${line + 1} uses .credentials.json for more than an existence check ` +
            "(docs/decisions/0002-claude-profiles-never-touch-logins.md).",
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return problems;
}

/** Walks up through path helpers to the first other call, which must be existsSync. */
function insideExistsCheck(node: ts.Node): boolean {
  for (let cur = node.parent; cur; cur = cur.parent) {
    if (!ts.isCallExpression(cur)) continue;
    const name = calleeName(cur);
    if (name === "existsSync") return true;
    if (name === "join" || name === "resolve") continue;
    return false;
  }
  return false;
}

function calleeName(call: ts.CallExpression): string | undefined {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return undefined;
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
      'export { type Profile, capture } from "../claude/ops";',
      'export * from "../claude/ops";',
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
      'export { type Command } from "commander";',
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
    const problems = sourceFiles(path.join(root, "src")).flatMap((file) =>
      credentialUses(path.relative(root, file), fs.readFileSync(file, "utf8")),
    );
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("the check rejects reads and accepts existence checks across lines", () => {
    const allowed = [
      'if (fs.existsSync(path.join(dir, ".credentials.json"))) return true;',
      'const signedIn = fs.existsSync(\n  path.join(\n    dir,\n    ".credentials.json",\n  ),\n);',
      "// a comment about .credentials.json",
    ];
    for (const src of allowed) expect(credentialUses("x.ts", src), src).toEqual([]);
    const forbidden = [
      'fs.readFileSync(path.join(dir, ".credentials.json"), "utf8");',
      'if (fs.existsSync(path.join(d, ".credentials.json"))) return !!fs.readFileSync(path.join(d, ".credentials.json"), "utf8");',
      'fs.copyFileSync(path.join(a, ".credentials.json"), b);',
      'const name = ".credentials.json";',
    ];
    for (const src of forbidden) expect(credentialUses("x.ts", src), src).not.toEqual([]);
  });
});

/**
 * Decision 0005: the session module only reads transcripts. It may not call a
 * file system function that writes, moves or deletes, and may open files only
 * for reading.
 */
const WRITING_CALLS =
  /^(write|writev|writeFile|appendFile|copyFile|cp|rename|unlink|rm|rmdir|mkdir|mkdtemp|symlink|link|truncate|ftruncate|utimes|futimes|lutimes|chmod|lchmod|chown|lchown|createWriteStream)(Sync)?$/;

function sessionWrites(fileName: string, source: string): string[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true);
  const problems: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const name = calleeName(node);
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart());
      const where = `${fileName}:${line + 1}`;
      if (name && WRITING_CALLS.test(name)) {
        problems.push(`${where} calls ${name} (docs/decisions/0005-continue-sessions-by-fork.md).`);
      }
      if (name === "openSync" || name === "open") {
        const flag = node.arguments[1];
        if (!flag || !ts.isStringLiteralLike(flag) || flag.text !== "r") {
          problems.push(`${where} opens a file without the "r" flag (decision 0005).`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return problems;
}

describe("decision 0005: continuing a conversation never writes a transcript", () => {
  it("the session module only reads", () => {
    const file = path.join(root, "src", "claude", "sessions.ts");
    const problems = sessionWrites("src/claude/sessions.ts", fs.readFileSync(file, "utf8"));
    expect(problems, problems.join("\n")).toEqual([]);
  });

  it("the check rejects writes and accepts reads", () => {
    for (const src of [
      'fs.writeFileSync(f, "x");',
      "fs.copyFileSync(a, b);",
      "fs.renameSync(a, b);",
      'fs.openSync(f, "a");',
      "fs.openSync(f);",
      "await fs.promises.appendFile(f, x);",
      "fs.rmSync(d, { recursive: true });",
    ]) {
      expect(sessionWrites("x.ts", src), src).not.toEqual([]);
    }
    for (const src of [
      'fs.readFileSync(f, "utf8");',
      'fs.openSync(f, "r");',
      "fs.readdirSync(d);",
      "fs.statSync(f);",
    ]) {
      expect(sessionWrites("x.ts", src), src).toEqual([]);
    }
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
