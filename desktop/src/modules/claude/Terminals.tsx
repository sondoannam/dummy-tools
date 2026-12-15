import { Plus, X } from "lucide-react";
import { useState } from "react";
import { cableFor } from "@/lib/cables";
import { useProfiles } from "@/lib/queries";
import { Button } from "@/shell/ui";

/**
 * Embedded terminals arrive in M6 (PTY tabs). This screen shows how the tabs will
 * look: each tab is one profile in one folder, with its 5-hour usage in the title.
 */
export function Terminals() {
  const { profiles } = useProfiles();
  const tabs = [
    { id: 1, profile: "work", folder: "billing-svc", used: 92 },
    { id: 2, profile: "main", folder: "dummy-tools", used: 31 },
  ];
  const [active, setActive] = useState(1);
  const tab = tabs.find((t) => t.id === active) ?? tabs[0];

  return (
    <div className="flex h-full flex-col">
      <div
        role="tablist"
        aria-label="Terminals"
        className="flex items-end gap-1 border-b border-line bg-sidebar px-3 pt-2"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={t.id === active}
            onClick={() => setActive(t.id)}
            className={`flex h-9 items-center gap-2 rounded-t-lg border border-b-0 px-3 ${
              t.id === active
                ? "border-line bg-[#101214] text-[#e9ebed]"
                : "border-transparent text-ink-2 hover:bg-hover"
            }`}
          >
            <span
              aria-hidden
              className="size-2 rounded-full"
              style={{ background: cableFor(t.profile, profiles) }}
            />
            {t.profile}: {t.folder}
            <span className={t.used >= 90 ? "text-hot" : "opacity-60"}>{t.used}%</span>
            <X size={13} className="opacity-50" aria-hidden />
          </button>
        ))}
        <Button size="sm" variant="quiet" className="mb-1" aria-label="New terminal">
          <Plus size={15} />
        </Button>
      </div>
      <div
        role="tabpanel"
        className="flex-1 overflow-auto bg-[#101214] p-4 font-mono text-[13px] leading-relaxed text-[#d6d9dc]"
      >
        <p className="text-[#8b939b]">
          ~/{tab.folder === "billing-svc" ? "work" : "code"}/{tab.folder} on profile {tab.profile}
        </p>
        <p>
          <span className="text-[#7fd1a0]">❯</span> claude --resume
        </p>
        <p className="text-[#8b939b]">
          Embedded terminals arrive in a later version. Until then, Open and Resume use your own
          terminal app.
        </p>
      </div>
    </div>
  );
}
