"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FacebookPost, SocialMeta } from "@/lib/types";

export interface ClipText {
  social: SocialMeta | null;
  scheduled: FacebookPost[];
  error?: string;
}

async function loadOrGenerate(fileId: string): Promise<ClipText> {
  try {
    const saved = await (await fetch(`/api/social?fileId=${fileId}`)).json();
    const scheduled: FacebookPost[] = saved.facebook ?? [];
    if (saved.social) return { social: saved.social, scheduled };
    const res = await fetch("/api/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileId, language: "English" }),
    });
    const body = await res.json();
    if (!res.ok) return { social: null, scheduled, error: body.error ?? "Could not write the text" };
    return { social: body.social, scheduled };
  } catch {
    return { social: null, scheduled: [], error: "Could not write the text" };
  }
}

/**
 * Writes title, description, tags and captions for every finished clip, one at a
 * time. Stops at the first failure (usually a missing key or a rate limit).
 */
export function useSocial(fileIds: string[]) {
  const [entries, setEntries] = useState<Record<string, ClipText>>({});
  const inFlight = useRef(new Set<string>());

  const error = fileIds.map((id) => entries[id]?.error).find(Boolean);
  const writing = error ? undefined : fileIds.find((id) => !entries[id]);

  useEffect(() => {
    if (!writing || inFlight.current.has(writing)) return;
    inFlight.current.add(writing);
    void loadOrGenerate(writing).then((result) => {
      inFlight.current.delete(writing);
      // don't overwrite anything the user saved while we were waiting
      setEntries((e) => (e[writing]?.social ? e : { ...e, [writing]: result }));
    });
  }, [writing]);

  const update = useCallback((fileId: string, patch: Partial<ClipText>) => {
    setEntries((e) => ({
      ...e,
      [fileId]: { ...(e[fileId] ?? { social: null, scheduled: [] }), error: undefined, ...patch },
    }));
  }, []);

  const retry = useCallback(() => {
    setEntries((e) => Object.fromEntries(Object.entries(e).filter(([, v]) => !v.error)));
  }, []);

  return {
    entries,
    writing,
    error,
    remaining: error ? 0 : fileIds.filter((id) => !entries[id]).length,
    update,
    retry,
  };
}
