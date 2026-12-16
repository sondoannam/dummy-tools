import { useEffect } from "react";
import { alertsFor, pruneSent, traySummary } from "@/lib/alerts";
import { useProfiles, useRpc } from "@/lib/queries";
import { notify, setTraySummary } from "@/lib/shell";
import { useUi } from "./store";
import { useUpdate } from "./updates";

const SENT = "dummie.alertsSent";
/** The last version a notification announced, so each release is announced once. */
const ANNOUNCED = "dummie.updateAnnounced";

function loadSent(): Set<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(SENT) ?? "[]");
    return new Set(Array.isArray(list) ? list.filter((k) => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}

function saveSent(sent: Set<string>): void {
  try {
    localStorage.setItem(SENT, JSON.stringify(pruneSent(sent)));
  } catch {
    // Without storage a notice may repeat after a restart; nothing else breaks.
  }
}

/**
 * Work the main window does while it is open or hidden: keep the tray's text
 * current, send a notification when a limit passes the warning level, and say
 * once when a new version is ready.
 * Only the main window runs it, so the popover never notifies a second time.
 */
export function Background() {
  const { profiles } = useProfiles();
  const usage = useRpc("usage.list", {});
  const warnAt = useUi((s) => s.warnAt);
  const notifyOn = useUi((s) => s.notifyOn);
  const trayTitle = useUi((s) => s.trayTitle);
  const rows = usage.data?.usage;
  const next = useUpdate().data?.available?.version;

  // Profiles arrive as a new list on every render: compare the text, not the list.
  const summary = rows ? JSON.stringify(traySummary(profiles, rows, trayTitle)) : null;
  useEffect(() => {
    if (summary) void setTraySummary(JSON.parse(summary)).catch(() => {});
  }, [summary]);

  useEffect(() => {
    if (!rows || !notifyOn) return;
    const sent = loadSent();
    const due = alertsFor(rows, warnAt, sent);
    if (due.length === 0) return;
    for (const alert of due) {
      for (const key of alert.keys) sent.add(key);
      void notify(alert.title, alert.body).catch(() => {});
    }
    saveSent(sent);
  }, [rows, warnAt, notifyOn]);

  useEffect(() => {
    if (!next) return;
    try {
      if (localStorage.getItem(ANNOUNCED) === next) return;
      localStorage.setItem(ANNOUNCED, next);
    } catch {
      // Without storage the notice may come again after a restart.
    }
    void notify(`dummie ${next} is ready`, "Install it from Settings.").catch(() => {});
  }, [next]);

  return null;
}
