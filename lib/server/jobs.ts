import { promises as fs } from "node:fs";
import path from "node:path";
import {
  CAPTION_ANIMATIONS,
  CAPTION_FONTS,
  CAPTION_LANGUAGES,
  DEFAULT_BRANDING,
  MAX_CLIPS,
  type Branding,
  type ClipStatus,
  type JobRequest,
  type JobStatus,
} from "../types";
import {
  buildSingleArgs,
  buildSplitArgs,
  outputSize,
  runFfmpeg,
  type Running,
} from "./ffmpeg";
import { requireGeminiKey, transcribe, type SpeechSource } from "./gemini";
import { buildAss, type Cue } from "./subtitles";
import { filePath, getMeta, makeJobDir, newId, removeFile, writeMeta, type FileMeta } from "./store";

interface Job {
  id: string;
  state: JobStatus["state"];
  startedAt: number;
  finishedAt?: number;
  error?: string;
  clips: ClipStatus[];
  clipStartedAt: number[];
  running: Running;
  abort: AbortController;
}

const g = globalThis as unknown as { __clipperJobs?: Map<string, Job> };
const jobs = (g.__clipperJobs ??= new Map<string, Job>());

// ---------------------------------------------------------------- validation

const num = (v: unknown, name: string, min = 0, max = 1e6) => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) {
    throw new Error(`Invalid ${name}`);
  }
  return v;
};
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : "");

const color = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
const oneOf = <T extends string>(v: unknown, allowed: T[]): T => (allowed.includes(v as T) ? (v as T) : allowed[0]);

function cleanBranding(b: Partial<Branding> | undefined): Branding {
  const corners = ["tl", "tr", "bl", "br"];
  const positions = ["top", "center", "bottom"];
  return {
    logoId: typeof b?.logoId === "string" ? b.logoId : undefined,
    logoCorner: corners.includes(b?.logoCorner as string) ? b!.logoCorner! : "tr",
    logoSize: num(b?.logoSize ?? 18, "logo size", 3, 60),
    captionSize: num(b?.captionSize ?? 5, "caption size", 2, 12),
    captionPosition: positions.includes(b?.captionPosition as string) ? b!.captionPosition! : "bottom",
    captionColor: color(b?.captionColor, DEFAULT_BRANDING.captionColor),
    autoCaptions: b?.autoCaptions === true,
    captionLanguage: oneOf(b?.captionLanguage, CAPTION_LANGUAGES),
    captionFont: oneOf(b?.captionFont, CAPTION_FONTS),
    captionAnimation: oneOf(b?.captionAnimation, CAPTION_ANIMATIONS.map((a) => a.value)),
    captionHighlight: color(b?.captionHighlight, DEFAULT_BRANDING.captionHighlight),
    captionBg: b?.captionBg !== false,
    captionBgColor: color(b?.captionBgColor, DEFAULT_BRANDING.captionBgColor),
    captionBgOpacity: num(b?.captionBgOpacity ?? 50, "caption background opacity", 0, 100),
  };
}

interface Plan {
  label: string;
  duration: number;
  caption: string;
  width: number;
  height: number;
  /** audio to transcribe for auto captions (empty when the clip is silent) */
  speech: SpeechSource[];
  /** builds ffmpeg args given output path + caption file */
  build: (output: string, captionFile: string | null) => string[];
}

async function requireVideo(id: unknown, role: string): Promise<FileMeta> {
  const m = typeof id === "string" ? await getMeta(id) : null;
  if (!m || m.kind !== "video") throw new Error(`${role} video not found — upload it again`);
  return m;
}

/** Mirrors the audio choice (and its fallbacks) used when rendering split clips. */
function splitSpeech(audio: string, top: SpeechSource | null, bottom: SpeechSource | null): SpeechSource[] {
  if (audio === "none") return [];
  if (audio === "mix") return [top, bottom].filter((s) => s !== null);
  const pick = audio === "bottom" ? (bottom ?? top) : (top ?? bottom);
  return pick ? [pick] : [];
}

async function plan(req: JobRequest): Promise<{ plans: Plan[]; branding: Branding; logoPath?: string }> {
  const branding = cleanBranding(req.branding);
  let logoPath: string | undefined;
  if (branding.logoId) {
    const m = await getMeta(branding.logoId);
    if (m?.kind === "image") logoPath = filePath(m.id);
    else branding.logoId = undefined;
  }
  if (!Array.isArray(req.clips) || req.clips.length === 0) throw new Error("Add at least one clip");
  if (req.clips.length > MAX_CLIPS) throw new Error(`Too many clips (max ${MAX_CLIPS})`);

  const plans: Plan[] = [];

  if (req.mode === "single") {
    const v = await requireVideo(req.videoId, "Source");
    const [w, h] = outputSize(req.format, v.width ?? 1280, v.height ?? 720);
    req.clips.forEach((c, i) => {
      const start = num(c.start, "clip start", 0, v.duration ?? 1e6);
      const end = num(c.end, "clip end", 0, 1e6);
      const duration = Math.min(end, v.duration ?? end) - start;
      if (duration < 0.1) throw new Error(`Clip ${i + 1}: end must be after start`);
      plans.push({
        label: `Clip ${i + 1}`,
        duration,
        caption: str(c.caption),
        width: w,
        height: h,
        speech: v.hasAudio ? [{ file: filePath(v.id), start }] : [],
        build: (output, captionFile) =>
          buildSingleArgs({
            input: filePath(v.id),
            start,
            duration,
            width: w,
            height: h,
            hasAudio: !!v.hasAudio,
            output,
            logoPath,
            branding,
            captionFile,
          }),
      });
    });
    return { plans, branding, logoPath };
  }

  if (req.mode === "split") {
    const top = await requireVideo(req.topId, "Top");
    const bottom = await requireVideo(req.bottomId, "Bottom");
    const audio = ["top", "bottom", "mix", "none"].includes(req.audio) ? req.audio : "top";
    req.clips.forEach((c, i) => {
      const topStart = num(c.topStart, "top start", 0, top.duration ?? 1e6);
      const bottomStart = num(c.bottomStart, "bottom start", 0, bottom.duration ?? 1e6);
      let duration = num(c.duration, "duration", 0, 1e6);
      duration = Math.min(duration, (top.duration ?? duration) - topStart, (bottom.duration ?? duration) - bottomStart);
      if (duration < 0.1) throw new Error(`Clip ${i + 1}: not enough footage after the start times`);
      plans.push({
        label: `Split clip ${i + 1}`,
        duration,
        caption: str(c.caption),
        width: 1080,
        height: 1920,
        speech: splitSpeech(
          audio,
          top.hasAudio ? { file: filePath(top.id), start: topStart } : null,
          bottom.hasAudio ? { file: filePath(bottom.id), start: bottomStart } : null,
        ),
        build: (output, captionFile) =>
          buildSplitArgs({
            top: filePath(top.id),
            bottom: filePath(bottom.id),
            topStart,
            bottomStart,
            duration,
            audio,
            topHasAudio: !!top.hasAudio,
            bottomHasAudio: !!bottom.hasAudio,
            output,
            logoPath,
            branding,
            captionFile,
          }),
      });
    });
    return { plans, branding, logoPath };
  }

  throw new Error("Unknown mode");
}

// ---------------------------------------------------------------- lifecycle

export async function startJob(req: JobRequest): Promise<string> {
  const { plans, branding } = await plan(req);
  if (branding.autoCaptions) requireGeminiKey(); // fail now rather than halfway through
  const id = newId();
  const dir = await makeJobDir(id);

  const job: Job = {
    id,
    state: "running",
    startedAt: Date.now(),
    clips: plans.map((p) => ({
      label: p.label,
      state: "queued",
      progress: 0,
      durationSec: p.duration,
      elapsedMs: 0,
    })),
    clipStartedAt: plans.map(() => 0),
    running: { cancelled: false },
    abort: new AbortController(),
  };
  jobs.set(id, job);
  void run(job, plans, branding, req, dir);
  return id;
}

async function run(job: Job, plans: Plan[], branding: Branding, req: JobRequest, dir: string) {
  try {
    for (let i = 0; i < plans.length; i++) {
      if (job.running.cancelled) throw new Error("cancelled");
      const p = plans[i];
      const c = job.clips[i];
      c.state = "running";
      job.clipStartedAt[i] = Date.now();

      let cues: Cue[] = [];
      if (branding.autoCaptions && p.speech.length) {
        c.stage = "Transcribing";
        cues = await transcribe(p.speech, p.duration, branding.captionLanguage, dir, job.running, job.abort.signal);
        if (job.running.cancelled) throw new Error("cancelled");
        c.stage = undefined;
      }

      let captionFile: string | null = null;
      if (p.caption.trim() || cues.length) {
        captionFile = `cap-${i}.ass`;
        const ass = buildAss({
          width: p.width,
          height: p.height,
          duration: p.duration,
          headline: p.caption,
          cues,
          branding,
        });
        await fs.writeFile(path.join(dir, captionFile), ass, "utf8");
      }

      const outId = newId();
      const outPath = filePath(outId);
      try {
        await runFfmpeg(
          p.build(outPath, captionFile),
          dir,
          p.duration,
          (pr) => {
            c.progress = pr;
            c.elapsedMs = Date.now() - job.clipStartedAt[i];
          },
          job.running,
        );
      } catch (e) {
        await removeFile(outId).catch(() => {});
        throw e;
      }
      const st = await fs.stat(outPath);
      await writeMeta({
        id: outId,
        name: `${req.mode === "split" ? "split" : "clip"}-${i + 1}.mp4`,
        mime: "video/mp4",
        kind: "output",
        size: st.size,
        duration: p.duration,
        width: p.width,
        height: p.height,
      });
      c.state = "done";
      c.progress = 1;
      c.fileId = outId;
      c.elapsedMs = Date.now() - job.clipStartedAt[i];
    }
    job.state = "done";
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (job.running.cancelled || msg === "cancelled") {
      job.state = "cancelled";
      job.clips.forEach((c) => c.state !== "done" && (c.state = "cancelled"));
    } else {
      job.state = "error";
      job.error = msg;
      const cur = job.clips.find((c) => c.state === "running");
      if (cur) cur.state = "error";
    }
  } finally {
    job.finishedAt = Date.now();
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export function getJob(id: string): JobStatus | null {
  const job = jobs.get(id);
  if (!job) return null;
  const total = job.clips.reduce((s, c) => s + c.durationSec, 0) || 1;
  const done = job.clips.reduce((s, c) => s + c.durationSec * c.progress, 0);
  return {
    id: job.id,
    state: job.state,
    progress: job.state === "done" ? 1 : done / total,
    elapsedMs: (job.finishedAt ?? Date.now()) - job.startedAt,
    error: job.error,
    clips: job.clips.map((c, i) =>
      c.state === "running" ? { ...c, elapsedMs: Date.now() - job.clipStartedAt[i] } : c,
    ),
  };
}

export function cancelJob(id: string): boolean {
  const job = jobs.get(id);
  if (!job || job.state !== "running") return false;
  job.running.cancelled = true;
  job.abort.abort();
  job.running.proc?.kill("SIGKILL");
  return true;
}
