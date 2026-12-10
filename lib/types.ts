export type Corner = "tl" | "tr" | "bl" | "br";
export type CaptionPosition = "top" | "center" | "bottom";
export type OutputFormat = "original" | "9:16" | "1:1" | "16:9";
export type AudioSource = "top" | "bottom" | "mix" | "none";
export type CaptionAnimation = "none" | "fade" | "pop" | "words" | "highlight" | "single";

export const CAPTION_ANIMATIONS: { value: CaptionAnimation; label: string }[] = [
  { value: "none", label: "None" },
  { value: "fade", label: "Fade in" },
  { value: "pop", label: "Pop" },
  { value: "words", label: "Word by word" },
  { value: "highlight", label: "Highlight word" },
  { value: "single", label: "One big word" },
];
/** Fonts that ship with Windows and macOS. Nirmala UI covers Hindi and Punjabi. */
export const CAPTION_FONTS = [
  "Arial", "Arial Black", "Impact", "Verdana", "Trebuchet MS", "Georgia", "Comic Sans MS", "Courier New", "Nirmala UI",
];
export const CAPTION_LANGUAGES = ["Same as spoken", "Hinglish (Hindi in Latin script)", "English (translated)"];

export interface UploadedFile {
  id: string;
  name: string;
  kind: "video" | "image";
  size: number;
  duration?: number;
  width?: number;
  height?: number;
  hasAudio?: boolean;
}

export interface Branding {
  logoId?: string;
  logoCorner: Corner;
  /** Logo width as % of output width (3-60) */
  logoSize: number;
  /** Caption font size as % of output height (2-12) */
  captionSize: number;
  captionPosition: CaptionPosition;
  /** #rrggbb */
  captionColor: string;
  /** transcribe speech and burn it in as timed captions */
  autoCaptions: boolean;
  captionLanguage: string;
  captionFont: string;
  captionAnimation: CaptionAnimation;
  /** color of the spoken word in the "highlight" animation */
  captionHighlight: string;
  captionBg: boolean;
  captionBgColor: string;
  /** 0-100 */
  captionBgOpacity: number;
}

export const DEFAULT_BRANDING: Branding = {
  logoCorner: "tr",
  logoSize: 18,
  captionSize: 5,
  captionPosition: "bottom",
  captionColor: "#ffffff",
  autoCaptions: false,
  captionLanguage: CAPTION_LANGUAGES[0],
  captionFont: "Arial",
  captionAnimation: "pop",
  captionHighlight: "#ffe600",
  captionBg: true,
  captionBgColor: "#000000",
  captionBgOpacity: 50,
};

export interface SingleClip {
  start: number;
  end: number;
  caption: string;
}

export interface SplitClip {
  topStart: number;
  bottomStart: number;
  duration: number;
  caption: string;
}

export type JobRequest =
  | {
      mode: "single";
      videoId: string;
      format: OutputFormat;
      clips: SingleClip[];
      branding: Branding;
    }
  | {
      mode: "split";
      topId: string;
      bottomId: string;
      audio: AudioSource;
      clips: SplitClip[];
      branding: Branding;
    };

export interface ClipStatus {
  label: string;
  state: "queued" | "running" | "done" | "error" | "cancelled";
  /** 0..1 */
  progress: number;
  durationSec: number;
  /** ms spent rendering this clip */
  elapsedMs: number;
  fileId?: string;
  /** what is happening before rendering starts, e.g. transcribing */
  stage?: string;
}

export interface JobStatus {
  id: string;
  state: "running" | "done" | "error" | "cancelled";
  /** 0..1 across all clips */
  progress: number;
  /** ms since the job started (frozen once finished) */
  elapsedMs: number;
  error?: string;
  clips: ClipStatus[];
}

/** Text generated for posting a clip. */
export interface SocialMeta {
  title: string;
  description: string;
  tags: string[];
  instagram: string;
  facebook: string;
}

/** A clip that has been scheduled on a Facebook Page. */
export interface FacebookPost {
  pageId: string;
  pageName: string;
  /** unix seconds */
  publishAt: number;
  postId: string;
  kind: "reel" | "video";
}

/** Most clips scheduled in one go. */
export const SCHEDULE_MAX_CLIPS = 50;
/** Facebook accepts publish times between these two limits. */
export const SCHEDULE_MIN_MINUTES = 10;
export const SCHEDULE_MAX_DAYS = 29;

/** Most clips a single job can render. */
export const MAX_CLIPS = 200;
