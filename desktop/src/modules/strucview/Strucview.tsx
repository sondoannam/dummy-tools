import { useNavigate } from "@tanstack/react-router";
import { Check, Copy, FolderOpen, ImagePlus, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { chooseFolder, copyText } from "@/lib/os";
import { useRpc } from "@/lib/queries";
import { inTauri } from "@/lib/rpc";
import { Button, Failure, PageHeader, useBusy } from "@/shell/ui";
import { useSnap } from "../snap/store";

const LEVELS = [1, 2, 3, 4, 5, "all"] as const;
const FORMATS = [
  { id: "text", title: "Text" },
  { id: "md", title: "Markdown" },
  { id: "json", title: "JSON" },
] as const;

export function Strucview() {
  const [dir, setDir] = useState("~/code/dummy-tools");
  const [level, setLevel] = useState<(typeof LEVELS)[number]>(2);
  const [gitignore, setGitignore] = useState(true);
  const [dirsOnly, setDirsOnly] = useState(false);
  const [format, setFormat] = useState<"text" | "md" | "json">("text");
  const [skip, setSkip] = useState<string[]>(["coverage"]);
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState(false);
  const work = useBusy();
  const navigate = useNavigate();
  const handOff = useSnap((s) => s.handOff);

  const tree = useRpc(
    "strucview.tree",
    { dir, level, gitignore, dirsOnly, format, skip },
    dir !== "",
  );

  const addSkip = (e: FormEvent) => {
    e.preventDefault();
    const v = draft.trim();
    if (v && !skip.includes(v)) setSkip([...skip, v]);
    setDraft("");
  };

  const segment = (on: boolean) =>
    `h-8 px-3 ${on ? "bg-ink text-pane font-semibold" : "text-ink-2 hover:bg-hover"}`;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="strucview"
        detail="Print a folder's tree for a prompt or a README. node_modules, dist, build and .git are skipped unless you ask."
      />
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,300px)_minmax(0,1fr)] max-[860px]:grid-cols-[minmax(0,1fr)]">
        <form
          className="space-y-5 overflow-y-auto border-r border-line px-6 py-5"
          onSubmit={(e) => e.preventDefault()}
        >
          <label className="block">
            <span className="mb-1 block font-semibold">Folder</span>
            <span className="flex gap-1.5">
              <input
                value={dir}
                onChange={(e) => setDir(e.target.value)}
                spellCheck={false}
                className="h-8 w-full rounded-md border border-line-strong bg-pane px-2.5 font-mono text-[12.5px] outline-none focus:outline-2 focus:outline-focus"
              />
              {inTauri() ? (
                <Button
                  aria-label="Choose a folder"
                  busy={work.busy("folder")}
                  onClick={() =>
                    work.run("folder", async () => {
                      const picked = await chooseFolder();
                      if (picked) setDir(picked);
                    })
                  }
                >
                  <FolderOpen size={15} />
                </Button>
              ) : null}
            </span>
          </label>

          <fieldset>
            <legend className="mb-1 font-semibold">Levels</legend>
            <div className="inline-flex overflow-hidden rounded-md border border-line-strong">
              {LEVELS.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={level === l}
                  onClick={() => setLevel(l)}
                  className={segment(level === l)}
                >
                  {l === "all" ? "All" : l}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-1 font-semibold">Show</legend>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={gitignore}
                onChange={(e) => setGitignore(e.target.checked)}
                className="size-4 accent-[var(--ink)]"
              />
              Hide what .gitignore ignores
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={dirsOnly}
                onChange={(e) => setDirsOnly(e.target.checked)}
                className="size-4 accent-[var(--ink)]"
              />
              Folders only
            </label>
          </fieldset>

          <div>
            <p className="mb-1 font-semibold" id="skip-label">
              Also skip
            </p>
            <ul className="mb-2 flex flex-wrap gap-1.5" aria-labelledby="skip-label">
              {skip.map((s) => (
                <li
                  key={s}
                  className="inline-flex items-center gap-1 rounded-full border border-line-strong py-0.5 pr-1 pl-2.5 font-mono text-[12px]"
                >
                  {s}
                  <button
                    type="button"
                    onClick={() => setSkip(skip.filter((x) => x !== s))}
                    className="rounded-full p-0.5 hover:bg-hover"
                    aria-label={`Stop skipping ${s}`}
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex gap-1.5">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addSkip(e)}
                placeholder="Folder name or path"
                aria-labelledby="skip-label"
                className="h-8 w-full rounded-md border border-line-strong bg-pane px-2.5 font-mono text-[12.5px] outline-none placeholder:font-sans placeholder:text-ink-3 focus:outline-2 focus:outline-focus"
              />
              <Button onClick={addSkip}>Add</Button>
            </div>
          </div>
        </form>

        <section aria-label="Tree" className="flex min-h-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-2.5">
            <fieldset className="m-0 inline-flex min-w-0 overflow-hidden rounded-md border border-line-strong p-0">
              <legend className="sr-only">Format</legend>
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={format === f.id}
                  onClick={() => setFormat(f.id)}
                  className={segment(format === f.id)}
                >
                  {f.title}
                </button>
              ))}
            </fieldset>
            <div className="flex items-center gap-3">
              {tree.data ? <span className="text-ink-3">{tree.data.entries} entries</span> : null}
              <Button
                disabled={!tree.data}
                onClick={() => {
                  if (!tree.data) return;
                  const out = tree.data.output;
                  // A picture of the tree reads better without the Markdown fence.
                  const fenced = /^```\w*\n([\s\S]*)\n```$/.exec(out);
                  handOff({
                    code: fenced ? fenced[1] : out,
                    lang: format === "json" ? "json" : "tree",
                    title: dir.split(/[\\/]/).filter(Boolean).pop() ?? "",
                  });
                  navigate({ to: "/snap" });
                }}
              >
                <ImagePlus size={15} aria-hidden />
                Create image
              </Button>
              <Button
                variant="primary"
                disabled={!tree.data}
                busy={work.busy("copy")}
                onClick={() =>
                  work.run("copy", async () => {
                    if (tree.data && (await copyText(tree.data.output))) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1600);
                    }
                  })
                }
              >
                {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
          {tree.error ? (
            <Failure error={tree.error} />
          ) : (
            <pre
              className="m-0 flex-1 overflow-auto bg-raised px-5 py-4 font-mono text-[13px] leading-[1.55] scrollbar-thin"
              aria-busy={tree.isFetching}
            >
              {tree.data?.output ?? ""}
            </pre>
          )}
        </section>
      </div>
    </div>
  );
}
