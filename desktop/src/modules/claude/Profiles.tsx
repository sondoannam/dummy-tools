import * as Dialog from "@radix-ui/react-dialog";
import { LogIn, Pencil, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useState } from "react";
import { cableFor } from "@/lib/cables";
import { openTerminal } from "@/lib/os";
import { useProfiles, useRpc, useRpcAction } from "@/lib/queries";
import { OpenMenu } from "@/shell/OpenMenu";
import { useUi } from "@/shell/store";
import { Button, Failure, Loading, PageHeader } from "@/shell/ui";
import { PendingLink, ProfileName, type ProfileRow } from "./parts";

const REFRESH = [
  "claude.profiles.list",
  "claude.profiles.extra",
  "claude.status",
  "usage.list",
  "claude.setup.matrix",
] as const;

function AddForm({ onDone }: { onDone: () => void }) {
  const add = useRpcAction("claude.profiles.add", [...REFRESH]);
  const toast = useUi((s) => s.toast);
  const [name, setName] = useState("");
  const [share, setShare] = useState(true);
  const dir = name ? `~/.claude-${name}` : "~/.claude-<name>";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate(
      { name: name.trim(), apply: share },
      {
        onSuccess: (r) => {
          toast(`Added ${r.profile.name}. Sign in to it to start using it.`);
          onDone();
        },
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-line-strong bg-raised p-4"
    >
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1">
          <span className="font-semibold">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="work"
            className="h-9 w-56 rounded-md border border-line-strong bg-pane px-2.5 outline-none focus:outline-2 focus:outline-focus"
            aria-describedby="add-dir"
          />
        </label>
        <p id="add-dir" className="pb-2 text-ink-2">
          Folder <code className="font-mono text-[12.5px]">{dir}</code>
        </p>
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={share}
          onChange={(e) => setShare(e.target.checked)}
          className="size-4 accent-[var(--ink)]"
        />
        Share the setup with it now
      </label>
      {add.error ? <p className="text-hot">{add.error.message}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={!name.trim()} busy={add.isPending}>
          {add.isPending ? "Adding…" : "Add profile"}
        </Button>
        <Button variant="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function LabelForm({ profile, onDone }: { profile: ProfileRow; onDone: () => void }) {
  const save = useRpcAction("claude.profiles.label", ["claude.profiles.extra"]);
  const [label, setLabel] = useState(profile.label ?? "");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ name: profile.name, label: label.trim() }, { onSuccess: onDone });
  };
  return (
    <form onSubmit={submit} className="mt-1.5 flex items-center gap-1.5">
      <label className="sr-only" htmlFor={`label-${profile.name}`}>
        Label for {profile.name}
      </label>
      <input
        id={`label-${profile.name}`}
        value={label}
        maxLength={60}
        // biome-ignore lint/a11y/noAutofocus: the field opens because the user asked to edit it
        autoFocus
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onDone()}
        placeholder="Work, Personal…"
        className="h-8 w-48 rounded-md border border-line-strong bg-pane px-2 outline-none focus:outline-2 focus:outline-focus"
      />
      <Button size="sm" type="submit" busy={save.isPending}>
        Save
      </Button>
      <Button size="sm" variant="quiet" onClick={onDone}>
        Cancel
      </Button>
      {save.error ? <span className="text-hot">{save.error.message}</span> : null}
    </form>
  );
}

function RemoveDialog({ profile, onClose }: { profile: ProfileRow | null; onClose: () => void }) {
  const remove = useRpcAction("claude.profiles.remove", [...REFRESH]);
  const toast = useUi((s) => s.toast);
  return (
    <Dialog.Root open={!!profile} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-overlay fixed inset-0 z-40 bg-black/25" />
        <Dialog.Content className="anim-pop fixed top-1/2 left-1/2 z-50 w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line-strong bg-pane p-5 shadow-[0_20px_50px_rgba(0,0,0,0.25)]">
          <Dialog.Title className="text-[16px] font-bold">
            Remove {profile?.name} from dummie?
          </Dialog.Title>
          <Dialog.Description className="mt-2 text-ink-2">
            dummie stops managing it. The folder, its login and its conversations stay on disk, so
            you can add it again later.
          </Dialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="quiet">Keep it</Button>
            </Dialog.Close>
            <Button
              variant="danger"
              busy={remove.isPending}
              onClick={() =>
                profile &&
                remove.mutate(
                  { name: profile.name },
                  {
                    onSuccess: () => {
                      toast(`Removed ${profile.name}. Its folder is still on disk.`);
                      onClose();
                    },
                  },
                )
              }
            >
              Remove {profile?.name}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Profiles() {
  const { profiles, isLoading, error } = useProfiles();
  const status = useRpc("claude.status", {});
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ProfileRow | null>(null);
  const [labelling, setLabelling] = useState<string | null>(null);

  if (isLoading) return <Loading />;
  if (error) return <Failure error={error} />;

  return (
    <div>
      <PageHeader
        title="Profiles"
        detail="Each profile is one Claude Code account with its own folder and login."
        actions={
          adding ? null : (
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus size={15} aria-hidden /> Add profile
            </Button>
          )
        }
      />
      <div className="space-y-5 px-6 py-5">
        {adding ? <AddForm onDone={() => setAdding(false)} /> : null}
        <ul className="divide-y divide-line border-y border-line">
          {profiles.map((p) => {
            const s = status.data?.profiles.find((x) => x.name === p.name);
            return (
              <li key={p.name} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3.5">
                <div className="min-w-[14rem] flex-1">
                  <span className="inline-flex items-center gap-1">
                    <ProfileName profile={p} color={cableFor(p.name, profiles)} />
                    {labelling === p.name ? null : (
                      <button
                        type="button"
                        onClick={() => setLabelling(p.name)}
                        aria-label={p.label ? `Change the label of ${p.name}` : `Label ${p.name}`}
                        title={p.label ? "Change the label" : "Add a label"}
                        className="rounded p-1 text-ink-3 hover:bg-hover hover:text-ink"
                      >
                        <Pencil size={13} aria-hidden />
                      </button>
                    )}
                  </span>
                  {labelling === p.name ? (
                    <LabelForm profile={p} onDone={() => setLabelling(null)} />
                  ) : null}
                  {p.account ? <p className="mt-0.5 text-[13px] text-ink-2">{p.account}</p> : null}
                  <p className="mt-0.5 font-mono text-[12px] text-ink-3">
                    {p.dir.replace(/^\/Users\/[^/]+|^\/home\/[^/]+/, "~")}
                    {p.default ? "  (default for a plain `claude`)" : ""}
                  </p>
                </div>
                <div className="w-48">
                  {s?.loggedIn ? (
                    <span className="text-ink-2">Signed in</span>
                  ) : (
                    <span className="font-semibold text-warn">Not signed in</span>
                  )}
                  <div className="text-[13px]">
                    <PendingLink count={s?.pending.length ?? 0} />
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {s?.loggedIn ? (
                    <OpenMenu profile={p}>
                      <Button size="sm" aria-label={`Open ${p.name}`}>
                        <LogIn size={14} aria-hidden />
                        Open
                      </Button>
                    </OpenMenu>
                  ) : (
                    <Button
                      size="sm"
                      onClick={() =>
                        openTerminal({ profile: p.name, configDir: p.dir, isDefault: p.default })
                      }
                    >
                      <LogIn size={14} aria-hidden />
                      Sign in
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={() => setRemoving(p)}
                    aria-label={`Remove ${p.name}`}
                  >
                    <Trash2 size={14} aria-hidden />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <RemoveDialog profile={removing} onClose={() => setRemoving(null)} />
    </div>
  );
}
