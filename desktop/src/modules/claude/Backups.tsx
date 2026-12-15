import { useState } from "react";
import { cableFor } from "@/lib/cables";
import { ago } from "@/lib/format";
import { useProfiles, useRpc, useRpcAction } from "@/lib/queries";
import { useUi } from "@/shell/store";
import { Button, Failure, Loading, PageHeader } from "@/shell/ui";

const KIND: Record<string, string> = {
  apply: "Before an apply",
  store: "Shared setup",
  safety: "Before a restore",
  unknown: "From dummie 2.1 or older",
};

export function Backups() {
  const { profiles } = useProfiles();
  const list = useRpc("claude.backups.list", {});
  const restore = useRpcAction("claude.backups.restore", [
    "claude.backups.list",
    "claude.setup.matrix",
    "claude.status",
    "claude.plan",
  ]);
  const toast = useUi((s) => s.toast);
  const [confirm, setConfirm] = useState<string | null>(null);

  if (list.isLoading) return <Loading />;
  if (list.error) return <Failure error={list.error} />;

  return (
    <div>
      <PageHeader
        title="Backups"
        detail="dummie keeps a backup before every apply and every capture. Restoring one undoes that change and keeps a backup of what it replaces."
      />
      <ul className="mx-6 my-5 divide-y divide-line border-y border-line">
        {(list.data?.backups ?? []).map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
            <div className="min-w-[16rem] flex-1">
              <p className="font-semibold">
                {KIND[b.kind]}
                {b.profile ? (
                  <>
                    {" "}
                    of <span style={{ color: cableFor(b.profile, profiles) }}>{b.profile}</span>
                  </>
                ) : null}
              </p>
              <p className="font-mono text-[12px] text-ink-3">{b.id}</p>
            </div>
            <span className="w-28 text-ink-2">{b.changes ? `${b.changes} items` : ""}</span>
            <span className="w-20 text-ink-3">{b.created ? ago(b.created) : ""}</span>
            <div className="w-40 text-right">
              {!b.restorable ? (
                <span className="text-[13px] text-ink-3">
                  {b.kind === "unknown" ? "Kept, cannot be undone" : "Kept for safety"}
                </span>
              ) : confirm === b.id ? (
                <span className="inline-flex gap-1">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={restore.isPending}
                    onClick={() =>
                      restore.mutate(
                        { id: b.id },
                        {
                          onSuccess: (r) => {
                            setConfirm(null);
                            toast(
                              `Restored ${r.restored.length} items and removed ${r.removed.length}. What it replaced is in a new backup.`,
                              r.safety,
                            );
                          },
                        },
                      )
                    }
                  >
                    Restore
                  </Button>
                  <Button size="sm" variant="quiet" onClick={() => setConfirm(null)}>
                    Cancel
                  </Button>
                </span>
              ) : (
                <Button size="sm" onClick={() => setConfirm(b.id)}>
                  Restore…
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
