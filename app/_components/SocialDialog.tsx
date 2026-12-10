"use client";
import { useState } from "react";
import type { SocialMeta } from "@/lib/types";
import Modal from "./Modal";
import { btn, btnPrimary, field, Label } from "./ui";
import type { ClipText } from "./useSocial";

const LANGUAGES = ["English", "Hindi", "Hinglish (Hindi in Latin script)", "Punjabi", "Spanish"];

const FIELDS = [
  { key: "title", label: "Title", rows: 1 },
  { key: "description", label: "Description", rows: 3 },
  { key: "tags", label: "Tags (comma separated)", rows: 2 },
  { key: "instagram", label: "Instagram caption", rows: 4 },
  { key: "facebook", label: "Facebook caption", rows: 4 },
] as const;

type Draft = Record<(typeof FIELDS)[number]["key"], string>;

const toDraft = (s: SocialMeta | null | undefined): Draft => ({
  title: s?.title ?? "",
  description: s?.description ?? "",
  tags: s?.tags.join(", ") ?? "",
  instagram: s?.instagram ?? "",
  facebook: s?.facebook ?? "",
});

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // clipboard API is unavailable over plain http on another device
      const t = document.createElement("textarea");
      t.value = text;
      (document.querySelector("dialog[open]") ?? document.body).appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }
  return (
    <button type="button" className={`${btn} mb-1.5 !py-0.5 text-xs`} onClick={copy}>
      {copied ? "Copied ✓" : "Copy"}
    </button>
  );
}

export default function SocialDialog({
  fileId,
  clipLabel,
  entry,
  writing,
  onSaved,
  onClose,
}: {
  fileId: string;
  clipLabel: string;
  entry: ClipText | undefined;
  /** the automatic text for this clip is still being written */
  writing: boolean;
  onSaved: (social: SocialMeta) => void;
  onClose: () => void;
}) {
  // null until the user types, so automatically written text can still appear
  const [edits, setEdits] = useState<Draft | null>(null);
  const [language, setLanguage] = useState(LANGUAGES[0]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<"save" | "generate" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draft = edits ?? toDraft(entry?.social);

  async function send(kind: "save" | "generate") {
    setBusy(kind);
    setError(null);
    try {
      const social = {
        ...draft,
        tags: draft.tags.split(",").map((t) => t.trim().replace(/^#+/, "")).filter(Boolean),
      };
      const res = await fetch("/api/social", {
        method: kind === "save" ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(kind === "save" ? { fileId, social } : { fileId, language, notes }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Something went wrong");
      onSaved(body.social);
      setEdits(null);
      if (kind === "save") onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal title={`${clipLabel}: details`} onClose={onClose}>
      {writing && !edits && <p className="text-sm text-violet-300">Gemini is writing the text for this clip…</p>}
      {(error ?? entry?.error) && (
        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error ?? entry?.error}
        </div>
      )}

      {FIELDS.map((f) => (
        <div key={f.key}>
          <div className="flex items-center justify-between">
            <Label>{f.label}</Label>
            <CopyButton text={draft[f.key]} />
          </div>
          <textarea
            aria-label={f.label}
            className={field}
            rows={f.rows}
            value={draft[f.key]}
            onChange={(e) => setEdits({ ...draft, [f.key]: e.target.value })}
          />
        </div>
      ))}

      <button type="button" className={`${btnPrimary} w-full`} disabled={busy !== null || !edits} onClick={() => send("save")}>
        {busy === "save" ? "Saving…" : "Save changes"}
      </button>

      <details className="rounded-lg border border-white/10 p-3">
        <summary className="cursor-pointer text-sm text-zinc-300">Write it again with Gemini</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-[12rem_1fr]">
          <div>
            <Label>Language</Label>
            <select className={field} value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </div>
          <div>
            <Label>About the video (optional)</Label>
            <input className={field} placeholder="e.g. cooking tips for beginners" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <button type="button" className={`${btn} mt-3`} disabled={busy !== null} onClick={() => send("generate")}>
          {busy === "generate" ? "Gemini is watching the clip…" : "Regenerate"}
        </button>
      </details>
    </Modal>
  );
}
