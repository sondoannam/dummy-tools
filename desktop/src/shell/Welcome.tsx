import * as Dialog from "@radix-ui/react-dialog";
import {
  Activity,
  FolderTree,
  Grid3x3,
  type LucideIcon,
  MessagesSquare,
  SlidersHorizontal,
  SquareTerminal,
  Users,
} from "lucide-react";
import { useState } from "react";
import { appIconSrc } from "@/lib/appIcon";
import { useProfiles, useRpc, useRpcAction } from "@/lib/queries";
import { AppIconPicker } from "./AppIconPicker";
import { THEMES, useUi } from "./store";
import { Button } from "./ui";

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: Users,
    title: "Profiles",
    text: "One folder and one login per Claude Code account.",
  },
  {
    icon: SlidersHorizontal,
    title: "Setup",
    text: "Skills, agents, settings and MCP servers kept once and shared by every profile.",
  },
  {
    icon: MessagesSquare,
    title: "Conversations",
    text: "Carry on a conversation in another profile when one hits its limit.",
  },
  {
    icon: Activity,
    title: "Usage",
    text: "The 5-hour and weekly limits of each profile, also in the menu bar.",
  },
  {
    icon: SquareTerminal,
    title: "Terminals",
    text: "Claude Code in tabs inside the app, one per profile.",
  },
  {
    icon: FolderTree,
    title: "Tools",
    text: "strucview draws a folder as a tree; Snap turns code into a picture.",
  },
  {
    icon: Grid3x3,
    title: "Focus",
    text: "Schulte tables to warm up before deep work, with your own times to beat.",
  },
];

const STEPS = ["Welcome", "What's inside", "Pick a look", "Usage"] as const;

function Features() {
  return (
    <ul className="grid grid-cols-2 gap-x-6 gap-y-4 max-[560px]:grid-cols-1">
      {FEATURES.map((f) => (
        <li key={f.title} className="flex gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-raised text-ink-2">
            <f.icon size={16} aria-hidden />
          </span>
          <span>
            <span className="block font-semibold">{f.title}</span>
            <span className="block text-[13px] text-ink-2">{f.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Looks() {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  return (
    <fieldset>
      <legend className="mb-3 text-ink-2">
        The app changes as you pick. Settings has the same list later.
      </legend>
      <div className="grid grid-cols-2 gap-2 max-[560px]:grid-cols-1">
        {THEMES.map((t) => (
          <label
            key={t.id}
            className={`flex h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 ${
              theme === t.id ? "border-ink bg-raised font-semibold" : "border-line hover:bg-hover"
            }`}
          >
            <input
              type="radio"
              name="welcome-theme"
              value={t.id}
              checked={theme === t.id}
              onChange={() => setTheme(t.id)}
              className="accent-[var(--ink)]"
            />
            {t.name}
          </label>
        ))}
      </div>
      <p className="mt-5 mb-3 text-ink-2">And the icon the app shows in the Dock:</p>
      <AppIconPicker name="welcome-app-icon" />
    </fieldset>
  );
}

/** Which profile to record, and whether it already is. */
function useMainUsage() {
  const { profiles } = useProfiles();
  const usage = useRpc("usage.list", {});
  const main = profiles.find((p) => p.default) ?? profiles[0];
  const tracking = !!usage.data?.usage.find((u) => u.profile === main?.name)?.tracking;
  return { main, tracking };
}

function UsageStep({ record, onRecord }: { record: boolean; onRecord: (on: boolean) => void }) {
  const { main, tracking } = useMainUsage();
  if (!main) {
    return (
      <p className="text-ink-2">
        Add a profile first, then turn on recording for it on the Usage screen.
      </p>
    );
  }
  if (tracking) {
    return (
      <p className="text-ink-2">
        Usage of <strong className="text-ink">{main.name}</strong> is already recorded. Its limits
        show on the Usage screen and in the menu bar.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 hover:bg-hover">
        <input
          type="checkbox"
          checked={record}
          onChange={(e) => onRecord(e.target.checked)}
          className="mt-1 accent-[var(--ink)]"
        />
        <span>
          <span className="block font-semibold">Record the usage of {main.name}</span>
          <span className="block text-[13px] text-ink-2">
            Claude Code then runs dummie as its status line, which notes the limits and still shows
            the status line you had.
          </span>
        </span>
      </label>
      <p className="text-[13px] text-ink-3">
        The numbers appear after Claude Code next answers in this profile. dummie never reads your
        login, so it can't ask Anthropic for them sooner. Stop it any time on the Usage screen.
      </p>
    </div>
  );
}

export function Welcome() {
  const open = useUi((s) => s.welcomeOpen);
  const setOpen = useUi((s) => s.setWelcomeOpen);
  const toast = useUi((s) => s.toast);
  const appIcon = useUi((s) => s.appIcon);
  const [step, setStep] = useState(0);
  const [record, setRecord] = useState(true);
  const { main, tracking } = useMainUsage();
  const track = useRpcAction("usage.track", ["usage.list", "claude.setup.matrix", "claude.status"]);

  const close = () => {
    setOpen(false);
    setStep(0);
  };
  const finish = () => {
    if (main && record && !tracking) {
      track.mutate(
        { profile: main.name, on: true },
        {
          onSuccess: () => {
            toast(`Recording the usage of ${main.name}. It shows after Claude Code next answers.`);
            close();
          },
        },
      );
    } else {
      close();
    }
  };
  const last = step === STEPS.length - 1;

  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o ? setOpen(true) : close())}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-overlay fixed inset-0 z-40 bg-black/30" />
        <Dialog.Content
          aria-describedby={undefined}
          className="anim-pop fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-3rem)] w-[min(640px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-line-strong bg-pane shadow-[0_24px_64px_rgba(0,0,0,0.3)]"
        >
          <div className="overflow-y-auto px-8 pt-8 pb-6">
            {step === 0 ? (
              <div className="flex flex-col items-start gap-4">
                <img src={appIconSrc(appIcon)} alt="" width={72} height={72} />
                <Dialog.Title className="text-[24px] font-bold tracking-[-0.02em]">
                  Your Claude Code accounts, side by side
                </Dialog.Title>
                <p className="text-ink-2">
                  dummie keeps one setup for all your Claude Code accounts, shows how much of each
                  limit is left, and lets you carry on in another account when one runs out.
                </p>
              </div>
            ) : (
              <>
                <Dialog.Title className="mb-5 text-[20px] font-bold tracking-[-0.01em]">
                  {step === 3 ? "See your limits from the start" : STEPS[step]}
                </Dialog.Title>
                {step === 1 ? <Features /> : null}
                {step === 2 ? <Looks /> : null}
                {step === 3 ? <UsageStep record={record} onRecord={setRecord} /> : null}
              </>
            )}
            {track.error ? (
              <p className="mt-3 text-[13px] text-hot">{track.error.message}</p>
            ) : null}
          </div>
          <div className="flex items-center gap-3 border-t border-line px-8 py-4">
            <ol aria-label={`Step ${step + 1} of ${STEPS.length}`} className="flex flex-1 gap-1.5">
              {STEPS.map((s, i) => (
                <li
                  key={s}
                  aria-current={i === step ? "step" : undefined}
                  className={`h-1.5 rounded-full ${i === step ? "w-5 bg-ink" : "w-1.5 bg-line-strong"}`}
                />
              ))}
            </ol>
            {step === 0 ? (
              <Button variant="quiet" onClick={close}>
                Skip
              </Button>
            ) : (
              <Button variant="quiet" onClick={() => setStep(step - 1)}>
                Back
              </Button>
            )}
            {last ? (
              <Button variant="primary" busy={track.isPending} onClick={finish}>
                {track.isPending ? "Starting…" : "Start using dummie"}
              </Button>
            ) : (
              <Button variant="primary" onClick={() => setStep(step + 1)}>
                {step === 0 ? "Show me around" : "Next"}
              </Button>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
