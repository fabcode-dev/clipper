"use client";
import { useEffect, useState } from "react";
import { SCHEDULE_MAX_CLIPS, SCHEDULE_MAX_DAYS, type FacebookPost } from "@/lib/types";
import { localDate, planSlots } from "../_lib/schedule";
import Modal from "./Modal";
import { btn, btnPrimary, field, Label } from "./ui";
import type { ClipText } from "./useSocial";

interface Status {
  configured: boolean;
  pages: { id: string; name: string }[];
}
interface Item {
  fileId: string;
  label: string;
  at: number;
  state: "waiting" | "uploading" | "done" | "failed";
  error?: string;
}

const when = (sec: number) =>
  new Date(sec * 1000).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export default function ScheduleDialog({
  clips,
  entries,
  remaining,
  onScheduled,
  onClose,
}: {
  clips: { fileId: string; label: string }[];
  entries: Record<string, ClipText>;
  /** clips whose captions are still being written */
  remaining: number;
  onScheduled: (fileId: string, post: FacebookPost) => void;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [chosenPage, setPage] = useState("");
  const [now] = useState(() => Date.now());
  const [startDate, setStartDate] = useState(() => localDate(Date.now()));
  const [times, setTimes] = useState(["18:00"]);
  const [items, setItems] = useState<Item[] | null>(null);
  const [running, setRunning] = useState(false);

  const connected = !!status?.pages.length;

  // Check the connection, and keep checking while the login happens in another tab.
  useEffect(() => {
    if (connected) return;
    let stop = false;
    const load = () =>
      fetch("/api/facebook", { cache: "no-store" })
        .then((r) => r.json())
        .then((s: Status) => !stop && setStatus(s))
        .catch(() => {});
    void load();
    const t = setInterval(load, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [connected]);

  const pageId = chosenPage || status?.pages[0]?.id || "";
  const posts = Object.values(entries).flatMap((e) => e.scheduled).filter((p) => p.pageId === pageId);
  const pending = clips.filter((c) => !entries[c.fileId]?.scheduled.some((p) => p.pageId === pageId));
  const batch = pending.slice(0, SCHEDULE_MAX_CLIPS);
  const slots = planSlots(startDate, times, batch.length, now, posts.map((p) => p.publishAt));
  const planned: Item[] = slots.map((at, i) => ({ ...batch[i], at, state: "waiting" }));
  const list = items ?? planned;
  const noCaption = planned.filter((p) => !entries[p.fileId]?.social?.facebook).length;

  async function schedule() {
    const queue = planned.map((p) => ({ ...p }));
    setItems(queue);
    setRunning(true);
    const mark = (i: number, patch: Partial<Item>) => {
      queue[i] = { ...queue[i], ...patch };
      setItems([...queue]);
    };
    for (let i = 0; i < queue.length; i++) {
      mark(i, { state: "uploading" });
      try {
        const res = await fetch("/api/facebook/schedule", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileId: queue[i].fileId, pageId, publishAt: queue[i].at }),
        });
        const body = await res.json();
        if (res.ok) {
          mark(i, { state: "done" });
          onScheduled(queue[i].fileId, body.post);
        } else {
          mark(i, { state: "failed", error: body.error });
          if (body.stop) break;
        }
      } catch {
        mark(i, { state: "failed", error: "Upload failed. Is the server running?" });
        break;
      }
    }
    setRunning(false);
  }

  async function disconnect() {
    await fetch("/api/facebook", { method: "DELETE" });
    setStatus((s) => s && { ...s, pages: [] });
    setPage("");
  }

  const done = items?.filter((i) => i.state === "done").length ?? 0;

  return (
    <Modal title="Schedule on Facebook" onClose={onClose}>
      {!status ? (
        <p className="text-sm text-zinc-400">Checking Facebook connection…</p>
      ) : !status.configured ? (
        <p className="text-sm text-zinc-300">
          Add <code>META_APP_ID</code> and <code>META_APP_SECRET</code> to your <code>.env</code> file and restart the
          server. The steps are in <code>docs/setup.md</code>.
        </p>
      ) : !connected ? (
        <div className="space-y-3">
          <p className="text-sm text-zinc-300">Sign in to Facebook and allow access to the Page you want to post on.</p>
          <a href="/api/facebook/login" target="_blank" rel="noopener" className={btnPrimary}>
            Connect Facebook
          </a>
          <p className="text-xs text-zinc-400">Opens in a new tab. This window updates once you are connected.</p>
        </div>
      ) : (
        <>
          <div>
            <div className="flex items-center justify-between">
              <Label>Which Page?</Label>
              <button type="button" className="mb-1.5 text-xs text-zinc-400 underline" disabled={running} onClick={disconnect}>
                Disconnect
              </button>
            </div>
            <select className={field} value={pageId} disabled={!!items} onChange={(e) => setPage(e.target.value)}>
              {status.pages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-zinc-400">
              Page missing? Press Disconnect, connect again, and tick that Page in the Facebook window.
            </p>
          </div>

          {!items && (
            <>
              <div>
                <Label>Start date</Label>
                <input
                  type="date"
                  className={field}
                  value={startDate}
                  min={localDate(now)}
                  max={localDate(now + SCHEDULE_MAX_DAYS * 86_400_000)}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div>
                <Label>Post every day at</Label>
                <div className="flex flex-wrap items-center gap-2">
                  {times.map((t, i) => (
                    <div key={i} className="flex items-center gap-1">
                      <input
                        type="time"
                        aria-label={`Post time ${i + 1}`}
                        className={`${field} !w-32`}
                        value={t}
                        onChange={(e) => setTimes(times.map((x, k) => (k === i ? e.target.value : x)))}
                      />
                      {times.length > 1 && (
                        <button
                          type="button"
                          className={btn}
                          aria-label={`Remove time ${i + 1}`}
                          onClick={() => setTimes(times.filter((_, k) => k !== i))}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                  <button type="button" className={btn} disabled={times.length >= 12} onClick={() => setTimes([...times, "12:00"])}>
                    + Add another time
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-zinc-400">Your local time. One clip is posted at each time.</p>
              </div>
            </>
          )}

          {!items && pending.length > planned.length && planned.length > 0 && (
            <p className="text-xs text-amber-400">
              Only {planned.length} of {pending.length} clips fit
              {planned.length === SCHEDULE_MAX_CLIPS
                ? ` (${SCHEDULE_MAX_CLIPS} at a time).`
                : `: Facebook allows scheduling up to ${SCHEDULE_MAX_DAYS} days ahead. Add more times per day to fit more.`}
            </p>
          )}

          {list.length > 0 ? (
            <ul className="max-h-56 divide-y divide-white/10 overflow-y-auto rounded-lg border border-white/10">
              {list.map((p) => (
                <li key={p.fileId} className="px-3 py-2 text-sm">
                  <div className="flex items-baseline gap-3">
                    <span className="shrink-0 font-medium">{p.label}</span>
                    <span className="min-w-0 flex-1 truncate text-zinc-400">{entries[p.fileId]?.social?.title}</span>
                    <span className="shrink-0 text-xs text-zinc-300">{when(p.at)}</span>
                    {items && (
                      <span className={`w-20 shrink-0 text-right text-xs ${p.state === "failed" ? "text-red-400" : "text-violet-300"}`}>
                        {p.state === "done" ? "Scheduled ✓" : p.state === "uploading" ? "Uploading…" : p.state === "failed" ? "Failed" : "Waiting"}
                      </span>
                    )}
                  </div>
                  {p.error && <div className="mt-1 text-xs text-red-400">{p.error}</div>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-400">
              {pending.length === 0 ? "All these clips are already scheduled on this Page." : "Pick a start date and time."}
            </p>
          )}

          {!items ? (
            <>
              {remaining > 0 ? (
                <p className="text-xs text-violet-300">Writing captions: {remaining} to go…</p>
              ) : (
                noCaption > 0 && (
                  <p className="text-xs text-amber-400">
                    {noCaption} clip{noCaption === 1 ? " has" : "s have"} no Facebook caption and will be posted without
                    text. Use “Edit details” to add one.
                  </p>
                )
              )}
              <button type="button" className={`${btnPrimary} w-full`} disabled={!planned.length || remaining > 0} onClick={schedule}>
                Schedule {planned.length} clip{planned.length === 1 ? "" : "s"}
              </button>
            </>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-zinc-300">
                {running ? `Uploading… ${done} of ${items.length} scheduled. Keep this page open.` : `${done} of ${items.length} scheduled.`}
              </p>
              {!running && (
                <button type="button" className={btn} onClick={() => setItems(null)}>
                  Back
                </button>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
