import { FolderOpen, GitBranch, Search } from "lucide-react";
import { useState } from "react";
import { cableFor } from "@/lib/cables";
import { ago, bytes, folder } from "@/lib/format";
import { openTerminal, reveal } from "@/lib/os";
import { useProfiles, useRpc, useSettled } from "@/lib/queries";
import { Button, Failure, Loading, Notice, PageHeader } from "@/shell/ui";

export function Conversations() {
  const { profiles } = useProfiles();
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  // The core filters, so a search covers every conversation and not only the first page
  const search = useSettled(query.trim());
  const list = useRpc(
    "claude.sessions.list",
    {
      limit: 200,
      ...(search ? { search } : {}),
      ...(only.length ? { profiles: only } : {}),
    },
    true,
    true,
  );
  const rows = list.data?.sessions ?? [];
  const filtered = search !== "" || only.length > 0;

  const current = rows.find((s) => s.id === picked) ?? rows[0];
  const detail = useRpc(
    "claude.sessions.detail",
    { profile: current?.profile ?? "", id: current?.id ?? "" },
    !!current,
  );

  if (list.isLoading) return <Loading />;
  if (list.error) return <Failure error={list.error} />;

  const toggle = (name: string) =>
    setOnly((o) => (o.includes(name) ? o.filter((x) => x !== name) : [...o, name]));
  const others = profiles.filter((p) => p.name !== current?.profile);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Conversations"
        detail={
          filtered
            ? `${list.data?.total ?? 0} conversations match`
            : `${list.data?.total ?? 0} conversations across ${profiles.length} profiles`
        }
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-3">
        <label className="flex h-8 w-72 items-center gap-2 rounded-md border border-line-strong px-2.5 focus-within:outline-2 focus-within:outline-focus">
          <Search size={15} className="text-ink-3" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by first prompt, folder or branch"
            className="w-full bg-transparent outline-none placeholder:text-ink-3"
            aria-label="Search conversations"
          />
        </label>
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Profiles</legend>
          {profiles.map((p) => {
            const on = only.includes(p.name);
            return (
              <button
                key={p.name}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(p.name)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 ${
                  on
                    ? "border-ink bg-ink text-pane"
                    : "border-line-strong text-ink-2 hover:bg-hover"
                }`}
              >
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ background: cableFor(p.name, profiles) }}
                />
                {p.name}
              </button>
            );
          })}
        </fieldset>
      </div>

      {rows.length === 0 ? (
        <Notice title="No conversation matches">Try fewer words, or show every profile.</Notice>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,380px)] max-[900px]:grid-cols-[minmax(0,1fr)]">
          <ul
            className="overflow-y-auto border-r border-line scrollbar-thin"
            aria-label="Conversations"
          >
            {rows.map((s) => {
              const active = s.id === current?.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setPicked(s.id)}
                    aria-current={active}
                    className={`grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-line px-6 py-2.5 text-left ${
                      active ? "bg-raised" : "hover:bg-hover"
                    }`}
                  >
                    <span
                      aria-hidden
                      className="size-2 translate-y-[-1px] rounded-full"
                      style={{ background: cableFor(s.profile, profiles) }}
                    />
                    <span className="truncate font-semibold">{s.title}</span>
                    <span className="text-[13px] text-ink-3">{ago(s.updated)}</span>
                    <span />
                    <span className="truncate text-[13px] text-ink-2">
                      {folder(s.cwd)}
                      {s.branch ? `, ${s.branch}` : ""}
                      {s.open ? (
                        <span className="ml-2 font-semibold text-good">Running now</span>
                      ) : null}
                    </span>
                    <span className="text-[13px] text-ink-3">{s.profile}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          {current ? (
            <aside
              className="overflow-y-auto p-5 max-[900px]:hidden"
              aria-label="Conversation details"
            >
              <h2 className="text-[16px] leading-snug font-bold">{current.title}</h2>
              <dl className="mt-3 grid grid-cols-[6rem_minmax(0,1fr)] gap-y-1.5 text-[13px]">
                <dt className="text-ink-3">Profile</dt>
                <dd
                  className="font-semibold"
                  style={{ color: cableFor(current.profile, profiles) }}
                >
                  {current.profile}
                </dd>
                <dt className="text-ink-3">Folder</dt>
                <dd className="flex items-center gap-1.5 font-mono text-[12px] break-all">
                  <FolderOpen size={13} className="shrink-0 text-ink-3" aria-hidden />
                  {current.cwd?.replace(/^\/Users\/[^/]+/, "~")}
                </dd>
                {current.branch ? (
                  <>
                    <dt className="text-ink-3">Branch</dt>
                    <dd className="flex items-center gap-1.5 font-mono text-[12px]">
                      <GitBranch size={13} className="text-ink-3" aria-hidden />
                      {current.branch}
                    </dd>
                  </>
                ) : null}
                <dt className="text-ink-3">Last active</dt>
                <dd>{new Date(current.updated).toLocaleString()}</dd>
                <dt className="text-ink-3">Size</dt>
                <dd>{bytes(current.bytes)}</dd>
              </dl>

              <h3 className="mt-5 mb-2 text-[13px] font-semibold text-ink-3">First prompts</h3>
              <ol className="space-y-2">
                {(detail.data?.prompts ?? []).map((p) => (
                  <li key={p} className="rounded-lg bg-raised px-3 py-2">
                    {p}
                  </li>
                ))}
              </ol>

              <div className="mt-5 flex flex-col gap-2">
                <Button
                  variant="primary"
                  onClick={() => {
                    const p = profiles.find((x) => x.name === current.profile);
                    if (p)
                      return openTerminal({
                        profile: p.name,
                        configDir: p.dir,
                        isDefault: p.default,
                        cwd: current.cwd,
                        args: ["--resume", current.id],
                      });
                  }}
                >
                  Resume in {current.profile}
                </Button>
                {others.map((p) => (
                  <Button
                    key={p.name}
                    onClick={() =>
                      openTerminal({
                        profile: p.name,
                        configDir: p.dir,
                        isDefault: p.default,
                        cwd: current.cwd,
                        args: ["--resume", current.id, "--fork-session"],
                      })
                    }
                  >
                    Continue a copy in {p.name}
                  </Button>
                ))}
                <Button variant="quiet" onClick={() => reveal(current.file)}>
                  Show the file
                </Button>
              </div>
            </aside>
          ) : null}
        </div>
      )}
    </div>
  );
}
