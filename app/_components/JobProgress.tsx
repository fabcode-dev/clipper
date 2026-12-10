"use client";
import { useEffect, useRef, useState } from "react";
import type { JobStatus } from "@/lib/types";
import { clock, fileUrl, fmt } from "../_lib/format";
import Pager, { usePager } from "./Pager";
import ScheduleDialog from "./ScheduleDialog";
import SocialDialog from "./SocialDialog";
import { btn, btnPrimary, card } from "./ui";
import { useSocial } from "./useSocial";

function Detail({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-zinc-200">{value}</dd>
    </div>
  );
}

export default function JobProgress({ jobId, onReset }: { jobId: string; onReset: () => void }) {
  const [snap, setSnap] = useState<{ status: JobStatus; at: number } | null>(null);
  const status = snap?.status ?? null;
  const [lost, setLost] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const ref = useRef<HTMLDivElement>(null);
  const pager = usePager(status?.clips ?? []);
  const [socialFor, setSocialFor] = useState<{ fileId: string; label: string } | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const ready = (status?.clips ?? []).flatMap((c) => (c.fileId ? [{ fileId: c.fileId, label: c.label }] : []));
  const text = useSocial(ready.map((c) => c.fileId));

  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  // Poll the server for progress until the job finishes.
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const res = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
        if (res.status === 404) return setLost(true);
        const s = (await res.json()) as JobStatus;
        if (stop) return;
        setSnap({ status: s, at: Date.now() });
        if (s.state !== "running") return;
      } catch {
        /* transient, retry */
      }
      if (!stop) timer = setTimeout(poll, 500);
    }
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [jobId]);

  const running = !status || status.state === "running";

  // Tick the visible timer between polls so it counts smoothly every second.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [running]);

  const elapsed = status ? status.elapsedMs + (running ? Math.max(0, now - snap!.at) : 0) : 0;
  const pct = status ? status.progress : 0;
  const eta = running && pct > 0.03 ? (elapsed / pct) * (1 - pct) : null;
  const current = status?.clips.findIndex((c) => c.state === "running") ?? -1;

  if (lost) {
    return (
      <div ref={ref} className={card}>
        <p className="text-sm text-red-400">This job was lost (the server may have restarted).</p>
        <button className={`${btn} mt-3`} onClick={onReset}>
          Start over
        </button>
      </div>
    );
  }

  const title =
    !status || status.state === "running"
      ? current >= 0
        ? `Clipping… ${status!.clips[current].label} of ${status!.clips.length}`
        : "Starting…"
      : status.state === "done"
        ? "All clips are ready"
        : status.state === "cancelled"
          ? "Cancelled"
          : "Something went wrong";

  return (
    <div ref={ref} className={`${card} space-y-5`}>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
        <div>
          <div className="text-xs font-medium uppercase tracking-wide text-zinc-400">
            {running ? "Time elapsed" : "Total time"}
          </div>
          <div
            role="timer"
            className={`font-mono text-5xl font-semibold tabular-nums ${running ? "text-violet-300" : "text-zinc-100"}`}
          >
            {clock(elapsed)}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium text-zinc-100">{title}</span>
            <span className="font-mono tabular-nums text-zinc-300">{Math.round(pct * 100)}%</span>
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full transition-[width] duration-500 ${
                status?.state === "error" ? "bg-red-500" : "bg-violet-500"
              }`}
              style={{ width: `${pct * 100}%` }}
            />
          </div>
          {running && (
            <div className="mt-1.5 text-xs text-zinc-400">
              {eta !== null ? `About ${clock(eta)} remaining` : "Estimating time remaining…"}
            </div>
          )}
        </div>
        {running ? (
          <button className={btn} onClick={() => fetch(`/api/jobs/${jobId}`, { method: "DELETE" })}>
            Cancel
          </button>
        ) : (
          <button className={btn} onClick={onReset}>
            Dismiss
          </button>
        )}
      </div>

      {status?.error && (
        <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
          {status.error}
        </pre>
      )}

      {ready.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-zinc-400">
            {text.error ? (
              <span role="alert" className="text-red-300">
                Couldn&apos;t write titles and captions: {text.error}{" "}
                <button type="button" className="underline" onClick={text.retry}>
                  Retry
                </button>
              </span>
            ) : text.remaining > 0 ? (
              `Writing titles and captions… ${ready.length - text.remaining} of ${ready.length}`
            ) : (
              "Titles and captions are ready."
            )}
          </div>
          {!running && (
            <div className="flex flex-wrap gap-2">
              <a href={`/api/jobs/${jobId}/zip`} download className={`${btn} !px-4 !py-2.5`}>
                Download all ({ready.length})
              </a>
              <button type="button" className={btnPrimary} onClick={() => setScheduling(true)}>
                Schedule on Facebook
              </button>
            </div>
          )}
        </div>
      )}

      {status && (
        <ul className="space-y-3">
          {pager.visible.map((c, i) => {
            const entry = c.fileId ? text.entries[c.fileId] : undefined;
            return (
              <li
                key={pager.offset + i}
                className="flex flex-col gap-4 rounded-xl border border-white/10 bg-black/20 p-3 sm:flex-row sm:items-start"
              >
                <div className="relative mx-auto flex aspect-[9/16] w-44 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black sm:mx-0">
                  {c.fileId ? (
                    <video src={fileUrl(c.fileId)} controls playsInline preload="metadata" className="h-full w-full object-contain" />
                  ) : (
                    <span className="text-xs text-zinc-500">
                      {c.state === "running" ? (c.stage ? `${c.stage}…` : `${Math.round(c.progress * 100)}%`) : ""}
                    </span>
                  )}
                  {c.state === "running" && (
                    <div className="absolute inset-x-0 bottom-0 h-1.5 bg-white/10">
                      <div className="h-full bg-violet-400 transition-[width] duration-500" style={{ width: `${c.progress * 100}%` }} />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-sm font-semibold text-zinc-100">{c.label}</span>
                    <span className="text-xs text-zinc-400">{fmt(c.durationSec)} long</span>
                    <span className="font-mono text-xs tabular-nums text-zinc-400">
                      {c.state === "queued" && "Waiting"}
                      {c.state === "running" && `${c.stage ?? "Clipping"} · ${clock(c.elapsedMs)}`}
                      {c.state === "done" && `Done in ${clock(c.elapsedMs)}`}
                      {c.state === "error" && "Failed"}
                      {c.state === "cancelled" && "Cancelled"}
                    </span>
                    {entry?.scheduled.map((p) => (
                      <span key={p.pageId} className="text-xs text-emerald-400">
                        ✓ Scheduled on {p.pageName},{" "}
                        {new Date(p.publishAt * 1000).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                      </span>
                    ))}
                  </div>

                  {entry?.social ? (
                    <dl className="space-y-3">
                      <Detail label="Title" value={entry.social.title} />
                      <Detail label="Description" value={entry.social.description} />
                      <Detail label="Tags" value={entry.social.tags.join(", ")} />
                      <Detail label="Instagram caption" value={entry.social.instagram} />
                      <Detail label="Facebook caption" value={entry.social.facebook} />
                    </dl>
                  ) : (
                    c.fileId && (
                      <p className="text-sm text-zinc-500">
                        {text.writing === c.fileId
                          ? "Writing title and captions…"
                          : text.error
                            ? "No title or captions yet. You can add them with Edit details."
                            : "Waiting for title and captions…"}
                      </p>
                    )
                  )}

                  {c.fileId && (
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`${fileUrl(c.fileId)}?download=1`}
                        className="rounded-lg bg-violet-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-violet-400"
                      >
                        Download
                      </a>
                      <button type="button" className={btn} onClick={() => setSocialFor({ fileId: c.fileId!, label: c.label })}>
                        Edit details
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Pager {...pager} />

      {socialFor && (
        <SocialDialog
          key={socialFor.fileId}
          fileId={socialFor.fileId}
          clipLabel={socialFor.label}
          entry={text.entries[socialFor.fileId]}
          writing={text.writing === socialFor.fileId}
          onSaved={(social) => text.update(socialFor.fileId, { social })}
          onClose={() => setSocialFor(null)}
        />
      )}

      {scheduling && (
        <ScheduleDialog
          clips={ready}
          entries={text.entries}
          remaining={text.remaining}
          onScheduled={(fileId, post) =>
            text.update(fileId, { scheduled: [...(text.entries[fileId]?.scheduled ?? []), post] })
          }
          onClose={() => setScheduling(false)}
        />
      )}
    </div>
  );
}
