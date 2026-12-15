import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ago,
  findSession,
  listSessions,
  planContinue,
  projectDirName,
  readHead,
  type SessionInfo,
  sessionDetail,
} from "../src/claude/sessions";
import type { ProfilesFile } from "../src/claude/store";

let root: string;
let data: ProfilesFile;
let work: string;

const ID = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;

/** Write a transcript the way Claude Code lays it out. */
function transcript(
  configDir: string,
  cwd: string,
  id: string,
  prompt: string,
  options: { mtime?: Date; folder?: string; extra?: string[] } = {},
): string {
  const folder = path.join(configDir, "projects", options.folder ?? projectDirName(cwd));
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${id}.jsonl`);
  const lines = [
    { type: "permission-mode", sessionId: id },
    {
      type: "user",
      isMeta: true,
      sessionId: id,
      cwd,
      message: { role: "user", content: "<local-command-caveat>ignore</local-command-caveat>" },
    },
    {
      type: "user",
      sessionId: id,
      cwd,
      gitBranch: "feat/x",
      message: { role: "user", content: [{ type: "text", text: prompt }] },
    },
    { type: "assistant", sessionId: id, message: { role: "assistant", content: "ok ".repeat(80) } },
  ];
  fs.writeFileSync(
    file,
    `${[...lines.map((l) => JSON.stringify(l)), ...(options.extra ?? [])].join("\n")}\n`,
  );
  if (options.mtime) fs.utimesSync(file, options.mtime, options.mtime);
  return file;
}

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dummie-sessions-")));
  work = path.join(root, "work", "proj");
  fs.mkdirSync(work, { recursive: true });
  data = {
    version: 1,
    profiles: {
      main: { dir: path.join(root, ".claude"), default: true },
      alt: { dir: path.join(root, ".claude-alt") },
      third: { dir: path.join(root, ".claude-third") },
    },
  };
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe("projectDirName", () => {
  it("replaces every character that is not a letter or digit", () => {
    expect(projectDirName("/home/u/my.app_v2")).toBe("-home-u-my-app-v2");
    expect(projectDirName("C:\\Users\\u\\app")).toBe("C--Users-u-app");
  });
});

describe("readHead", () => {
  it("skips meta entries and command markup to find the first typed prompt", () => {
    const file = transcript(data.profiles.main.dir, work, ID(1), "  Fix   the\nlogin bug  ");
    expect(readHead(file)).toEqual({
      id: ID(1),
      cwd: work,
      branch: "feat/x",
      title: "Fix the login bug",
    });
  });

  it("keeps typed text in tags but drops markup Claude Code adds", () => {
    const file = path.join(root, "tags.jsonl");
    const user = (content: string) =>
      JSON.stringify({ type: "user", sessionId: "s", message: { content } });
    fs.writeFileSync(
      file,
      `${user("<system-reminder>context</system-reminder>")}\n${user("<task>Fix the upload test</task>")}\n`,
    );
    expect(readHead(file).title).toBe("<task>Fix the upload test</task>");
  });

  it("ignores lines that are not JSON", () => {
    const file = path.join(root, "x.jsonl");
    fs.writeFileSync(
      file,
      `not json\n${JSON.stringify({ type: "user", sessionId: "s", message: { content: "hi" } })}\n{"cut`,
    );
    expect(readHead(file)).toMatchObject({ id: "s", title: "hi" });
  });
});

describe("listSessions", () => {
  it("lists conversations for a directory across profiles, newest first", () => {
    transcript(data.profiles.main.dir, work, ID(1), "older", { mtime: new Date(2026, 0, 1) });
    transcript(data.profiles.alt.dir, work, ID(2), "newer", { mtime: new Date(2026, 0, 2) });
    transcript(data.profiles.alt.dir, path.join(root, "other"), ID(3), "elsewhere");

    const here = listSessions(data, ["main", "alt", "third"], { cwd: work });
    expect(here.map((s) => [s.profile, s.title])).toEqual([
      ["alt", "newer"],
      ["main", "older"],
    ]);
    expect(listSessions(data, ["main", "alt"])).toHaveLength(3);
    expect(listSessions(data, ["main"], { cwd: work })).toHaveLength(1);
  });

  it("leaves out tiny files, files with no typed prompt and files not named by id", () => {
    const folder = path.join(data.profiles.main.dir, "projects", projectDirName(work));
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, `${ID(4)}.jsonl`), "{}\n");
    fs.writeFileSync(
      path.join(folder, `${ID(5)}.jsonl`),
      `${JSON.stringify({ type: "assistant", sessionId: ID(5), message: { content: "x".repeat(300) } })}\n`,
    );
    transcript(data.profiles.main.dir, work, "agent-abc", "subagent");
    expect(listSessions(data, ["main"], { cwd: work })).toEqual([]);
  });

  it("checks the recorded directory when two paths share a folder name", () => {
    const dashed = path.join(root, "work-proj");
    // work/proj and work-proj both become ...-work-proj
    transcript(data.profiles.main.dir, dashed, ID(6), "dashed", {
      folder: projectDirName(work),
    });
    expect(listSessions(data, ["main"], { cwd: work })).toEqual([]);
  });

  it("finds a folder whose long name Claude Code shortened", () => {
    const deep = path.join(root, "x".repeat(120), "y".repeat(120));
    fs.mkdirSync(deep, { recursive: true });
    const folder = `${projectDirName(deep).slice(0, 200)}-1a2b3c`;
    transcript(data.profiles.main.dir, deep, ID(7), "deep", { folder });
    expect(listSessions(data, ["main"], { cwd: deep }).map((s) => s.title)).toEqual(["deep"]);
  });

  it("marks a conversation that a running process of the profile has open", () => {
    transcript(data.profiles.main.dir, work, ID(1), "live");
    transcript(data.profiles.main.dir, work, ID(2), "closed");
    const sessions = path.join(data.profiles.main.dir, "sessions");
    fs.mkdirSync(sessions, { recursive: true });
    fs.writeFileSync(
      path.join(sessions, `${process.pid}.json`),
      JSON.stringify({ pid: process.pid, sessionId: ID(1) }),
    );
    fs.writeFileSync(
      path.join(sessions, "999999999.json"),
      JSON.stringify({ pid: 999999999, sessionId: ID(2) }),
    );
    fs.writeFileSync(path.join(sessions, "broken.json"), "{");
    const byTitle = Object.fromEntries(listSessions(data, ["main"]).map((s) => [s.title, s.open]));
    expect(byTitle).toEqual({ live: true, closed: false });
  });

  it("never changes a transcript", () => {
    const file = transcript(data.profiles.main.dir, work, ID(1), "keep me");
    const before = fs.readFileSync(file);
    const stat = fs.statSync(file);
    listSessions(data, ["main"], { cwd: work });
    planContinue(data, "alt", { cwd: work });
    expect(fs.readFileSync(file).equals(before)).toBe(true);
    expect(fs.statSync(file).mtimeMs).toBe(stat.mtimeMs);
  });
});

describe("searching and reading one conversation", () => {
  it("keeps conversations whose prompt, folder, branch or id holds every word", () => {
    transcript(data.profiles.main.dir, work, ID(1), "Fix the login bug");
    transcript(data.profiles.main.dir, path.join(root, "api"), ID(2), "add rate limits");
    const found = (search: string) => listSessions(data, ["main"], { search }).map((s) => s.title);
    expect(found("LOGIN fix")).toEqual(["Fix the login bug"]);
    expect(found("proj")).toEqual(["Fix the login bug"]);
    expect(found("feat/x").sort()).toEqual(["Fix the login bug", "add rate limits"]);
    expect(found("22222222")).toEqual(["add rate limits"]);
    expect(found("login limits")).toEqual([]);
    expect(found("  ")).toHaveLength(2);
  });

  it("returns the first typed prompts of a conversation", () => {
    const extra = ["second", "third"].map((text) =>
      JSON.stringify({ type: "user", sessionId: ID(1), message: { role: "user", content: text } }),
    );
    transcript(data.profiles.main.dir, work, ID(1), "first", { extra });
    expect(sessionDetail(data, "main", ID(1))).toEqual({
      id: ID(1),
      prompts: ["first", "second", "third"],
    });
  });

  it("refuses an id that is not a conversation id instead of reading another path", () => {
    transcript(data.profiles.main.dir, work, ID(1), "first");
    expect(() => sessionDetail(data, "main", ID(2))).toThrow(/No conversation/);
    expect(() => sessionDetail(data, "main", `../${ID(1)}`)).toThrow(/No conversation/);
    expect(() => sessionDetail(data, "alt", ID(1))).toThrow(/No conversation/);
  });
});

describe("findSession", () => {
  const s = (id: string, profile = "main") => ({ id, profile }) as SessionInfo;

  it("matches a full id or a unique prefix, case-insensitively", () => {
    const list = [s("abcd1234-x"), s("abef5678-y")];
    expect(findSession(list, "ABCD").id).toBe("abcd1234-x");
    expect(findSession(list, "abef5678-y").id).toBe("abef5678-y");
  });

  it("refuses a prefix that matches more than one, or none", () => {
    const list = [s("abcd1234-x"), s("abef5678-y", "alt")];
    expect(() => findSession(list, "ab")).toThrow(/more than one.*alt:abef5678-y/);
    expect(() => findSession(list, "zz")).toThrow(/No saved conversation matches "zz"/);
  });
});

describe("planContinue", () => {
  it("takes the newest conversation here from the other profiles and forks it", () => {
    transcript(data.profiles.main.dir, work, ID(1), "from main", { mtime: new Date(2026, 0, 1) });
    const file = transcript(data.profiles.third.dir, work, ID(2), "from third", {
      mtime: new Date(2026, 0, 3),
    });
    // The target's own conversations are not candidates
    transcript(data.profiles.alt.dir, work, ID(3), "already alt", { mtime: new Date(2026, 0, 9) });

    const plan = planContinue(data, "alt", {
      cwd: root,
      session: "2222",
      extra: ["--model", "opus"],
    });
    expect(plan.session.profile).toBe("third");
    expect(plan.args).toEqual(["--resume", file, "--fork-session", "--model", "opus"]);
    // Claude Code starts where the conversation was recorded
    expect(plan.cwd).toBe(work);

    expect(planContinue(data, "alt", { cwd: work }).session.title).toBe("from third");
    expect(planContinue(data, "alt", { cwd: work, from: "main" }).session.title).toBe("from main");
  });

  it("starts in the current directory when the recorded one is gone", () => {
    const gone = path.join(root, "gone");
    transcript(data.profiles.main.dir, gone, ID(1), "old place");
    expect(planContinue(data, "alt", { cwd: work, session: ID(1) }).cwd).toBe(work);
  });

  it("explains what is wrong instead of guessing", () => {
    expect(() => planContinue(data, "nope", { cwd: work })).toThrow(/Unknown profile "nope"/);
    expect(() => planContinue(data, "alt", { cwd: work, from: "alt" })).toThrow(
      /both the source and the target/,
    );
    expect(() => planContinue(data, "alt", { cwd: work })).toThrow(
      /No saved conversation for .* in main, third/,
    );
    const single: ProfilesFile = { version: 1, profiles: { main: data.profiles.main } };
    expect(() => planContinue(single, "main", { cwd: work })).toThrow(/no other profile/);
  });
});

describe("ago", () => {
  it("rounds down to the largest whole unit", () => {
    const now = new Date(2026, 0, 10, 12, 0, 0);
    const earlier = (s: number) => new Date(now.getTime() - s * 1000);
    expect(ago(earlier(30), now)).toBe("just now");
    expect(ago(earlier(125), now)).toBe("2m ago");
    expect(ago(earlier(3 * 3600 + 10), now)).toBe("3h ago");
    expect(ago(earlier(2 * 86400), now)).toBe("2d ago");
  });
});
