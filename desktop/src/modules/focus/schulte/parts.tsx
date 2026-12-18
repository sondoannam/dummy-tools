import { Link, useRouterState } from "@tanstack/react-router";
import { PageHeader } from "@/shell/ui";

export const TRAIN_PATH = "/focus/schulte";
export const HISTORY_PATH = "/focus/schulte/history";

/** The page header both Schulte screens share, with Train and History as tabs. */
export function SchulteHeader() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const tab = (to: string, title: string) => {
    const on = path === to;
    return (
      <Link
        to={to}
        aria-current={on ? "page" : undefined}
        className={`inline-flex h-8 items-center px-3 ${on ? "bg-ink font-semibold text-pane" : "text-ink-2 hover:bg-hover"}`}
      >
        {title}
      </Link>
    );
  };
  return (
    <PageHeader
      title="Schulte table"
      detail="Find every number in order, as fast as you can, with your eyes resting on the centre."
      actions={
        <nav
          aria-label="Schulte table"
          className="inline-flex overflow-hidden rounded-md border border-line-strong"
        >
          {tab(TRAIN_PATH, "Train")}
          {tab(HISTORY_PATH, "History")}
        </nav>
      }
    />
  );
}

export const segment = (on: boolean) =>
  `h-8 px-3 disabled:opacity-40 ${on ? "bg-ink font-semibold text-pane" : "text-ink-2 hover:bg-hover"}`;
