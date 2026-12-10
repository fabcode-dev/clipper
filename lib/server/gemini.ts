import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SocialMeta } from "../types";
import { runFfmpeg, type Running } from "./ffmpeg";
import type { Cue } from "./subtitles";
import { filePath, newId } from "./store";

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const BASE_URL = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
/** Only this much of a very long clip is sent, to keep the request small. */
const MAX_SECONDS = 600;
const MAX_BYTES = 18 * 1024 * 1024;

export class GeminiError extends Error {}

/** A small low-res copy of the clip: enough to see and hear it, quick to upload. */
async function makePreview(fileId: string): Promise<Buffer> {
  const out = path.join(os.tmpdir(), `clipper-preview-${newId()}.mp4`);
  try {
    await runFfmpeg(
      [
        "-y", "-hide_banner", "-loglevel", "error", "-t", String(MAX_SECONDS), "-i", filePath(fileId),
        "-vf", "scale=w=480:h=480:force_original_aspect_ratio=decrease:force_divisible_by=2,fps=5",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "32", "-maxrate", "150k", "-bufsize", "300k",
        "-c:a", "aac", "-ac", "1", "-b:a", "48k", "-movflags", "+faststart", out,
      ],
      os.tmpdir(),
      0,
      () => {},
      { cancelled: false },
    );
    const data = await fs.readFile(out);
    if (data.length > MAX_BYTES) throw new GeminiError("This clip is too long to analyze. Try a shorter clip.");
    return data;
  } finally {
    await fs.rm(out, { force: true });
  }
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    description: { type: "STRING" },
    tags: { type: "ARRAY", items: { type: "STRING" } },
    instagram: { type: "STRING" },
    facebook: { type: "STRING" },
  },
  required: ["title", "description", "tags", "instagram", "facebook"],
};

function prompt(language: string, notes: string) {
  return [
    "You write social media metadata for short video clips.",
    "Watch and listen to the attached clip, then write:",
    "- title: a catchy, honest title for YouTube Shorts, at most 90 characters.",
    "- description: 2 to 4 sentences for the YouTube description.",
    "- tags: 10 to 15 search tags, without the # sign.",
    "- instagram: an Instagram caption with a strong first line, a few emojis, a call to action, then 5 to 10 hashtags.",
    "- facebook: a Facebook caption in a conversational tone that invites comments, with at most 3 hashtags.",
    `Write everything in ${language}.`,
    "Describe only what is actually in the clip. Do not invent names, numbers or events.",
    notes && `Background from the creator about this video: ${notes}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function requireGeminiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new GeminiError("GEMINI_API_KEY is empty. Add your key to the .env file and restart the server.");
  return key;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      resolve();
    });
  });

/** Sends one media file plus a prompt to Gemini and returns the parsed JSON answer. */
async function ask(mimeType: string, data: Buffer, text: string, schema: object, signal?: AbortSignal): Promise<unknown> {
  const key = requireGeminiKey();
  const body = JSON.stringify({
    contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: data.toString("base64") } }, { text }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: schema },
  });

  // rate limits and brief overloads are common when captioning many clips, so wait and retry
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      const timeout = AbortSignal.timeout(180_000);
      res = await fetch(`${BASE_URL}/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch {
      throw new GeminiError("Could not reach Gemini. Check your internet connection and try again.");
    }

    if ((res.status === 429 || res.status === 503) && attempt < 2 && !signal?.aborted) {
      await sleep(20_000 * (attempt + 1), signal);
      continue;
    }
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 429) throw new GeminiError("Gemini rate limit reached. Wait a minute and try again.");
      throw new GeminiError(`Gemini error ${res.status}: ${json?.error?.message ?? res.statusText}`);
    }
    const parts: { text?: string; thought?: boolean }[] = json?.candidates?.[0]?.content?.parts ?? [];
    try {
      return JSON.parse(parts.filter((p) => !p.thought).map((p) => p.text ?? "").join(""));
    } catch {
      throw new GeminiError("Gemini returned an unexpected answer. Try again.");
    }
  }
}

export interface SpeechSource {
  file: string;
  start: number;
}

const CUES_SCHEMA = {
  type: "ARRAY",
  items: {
    type: "OBJECT",
    properties: { start: { type: "NUMBER" }, end: { type: "NUMBER" }, text: { type: "STRING" } },
    required: ["start", "end", "text"],
  },
};

/** Speech in the clip as short timed phrases. Returns [] if nobody speaks. */
export async function transcribe(
  sources: SpeechSource[],
  duration: number,
  language: string,
  dir: string,
  running: Running,
  signal: AbortSignal,
): Promise<Cue[]> {
  const audio = path.join(dir, `speech-${newId()}.mp3`);
  const args = ["-y", "-hide_banner", "-loglevel", "error"];
  for (const s of sources) args.push("-ss", String(s.start), "-t", String(duration), "-i", s.file);
  if (sources.length > 1) args.push("-filter_complex", "amix=inputs=2:duration=first:normalize=0");
  args.push("-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", audio);
  await runFfmpeg(args, dir, 0, () => {}, running);
  const data = await fs.readFile(audio);
  await fs.rm(audio, { force: true });
  if (data.length > MAX_BYTES) throw new GeminiError("This clip is too long for auto captions. Try a shorter clip.");

  const wording =
    language === "Same as spoken"
      ? "Write the words in the language they are spoken, in its usual script."
      : language.startsWith("Hinglish")
        ? "Write Hindi speech in Latin script (Hinglish)."
        : "Translate the speech into English.";
  const answer = await ask(
    "audio/mp3",
    data,
    [
      `Create video subtitles for this audio, which is ${duration.toFixed(1)} seconds long.`,
      "Split the speech into short phrases of at most 6 words each.",
      "For each phrase give start and end as seconds from the beginning of the audio, matched closely to when it is spoken.",
      wording,
      "Return an empty list if there is no speech. Do not describe music or sounds.",
    ].join("\n"),
    CUES_SCHEMA,
    signal,
  );

  if (!Array.isArray(answer)) throw new GeminiError("Gemini returned an unexpected answer. Try again.");
  const cues = answer
    .map((c) => ({ start: Number(c?.start), end: Number(c?.end), text: String(c?.text ?? "").trim() }))
    .filter((c) => c.text && Number.isFinite(c.start) && Number.isFinite(c.end) && c.start < duration)
    .sort((a, b) => a.start - b.start);
  // keep phrases inside the clip and stop them overlapping each other
  return cues
    .map((c, i) => ({
      ...c,
      start: Math.max(0, c.start),
      end: Math.min(c.end, cues[i + 1]?.start ?? duration, duration),
    }))
    .filter((c) => c.end - c.start > 0.05);
}

export async function generateSocial(fileId: string, language: string, notes: string): Promise<SocialMeta> {
  requireGeminiKey();
  const video = await makePreview(fileId);
  const j = (await ask("video/mp4", video, prompt(language, notes), SCHEMA)) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  return {
    title: str(j.title),
    description: str(j.description),
    tags: Array.isArray(j.tags) ? j.tags.map((t: unknown) => str(t).replace(/^#+/, "")).filter(Boolean) : [],
    instagram: str(j.instagram),
    facebook: str(j.facebook),
  };
}
