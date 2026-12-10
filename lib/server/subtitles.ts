import type { Branding, CaptionPosition } from "../types";

/** A phrase shown from `start` to `end` (seconds within the clip). */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

/** #rrggbb + opacity (0-100) -> ASS &HAABBGGRR (alpha 00 = opaque) */
function assColor(hex: string, opacity = 100) {
  const [r, g, b] = [1, 3, 5].map((i) => hex.slice(i, i + 2));
  const a = Math.round(255 * (1 - opacity / 100)).toString(16).padStart(2, "0");
  return `&H${a}${b}${g}${r}`.toUpperCase();
}
/** colour for inline override tags, which carry no alpha */
const inline = (hex: string) => `&H${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&`.toUpperCase();

function time(sec: number) {
  const cs = Math.max(0, Math.round(sec * 100));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(cs / 360000)}:${p(Math.floor(cs / 6000) % 60)}:${p(Math.floor(cs / 100) % 60)}.${p(cs % 100)}`;
}

/** Braces and backslashes are ASS control characters. */
const clean = (s: string) => s.replace(/\{/g, "(").replace(/\}/g, ")").replace(/\\/g, "/");

/** Spread a phrase's time over its words, longer words getting more. */
function wordTimes(cue: Cue) {
  const words = cue.text.split(/\s+/).filter(Boolean);
  const total = words.reduce((s, w) => s + w.length + 1, 0);
  let t = cue.start;
  return words.map((word) => {
    const start = t;
    t += ((cue.end - cue.start) * (word.length + 1)) / total;
    return { word, start, end: t };
  });
}

const POP = "{\\fscx60\\fscy60\\t(0,110,\\fscx112\\fscy112)\\t(110,200,\\fscx100\\fscy100)}";
const FADE = "{\\fad(250,150)}";
const HIDE = "{\\1a&HFF&\\3a&HFF&}";
const SHOW = "{\\1a&H00&\\3a&H00&}";

function events(style: string, cue: Cue, b: Branding): string[] {
  const line = (start: number, end: number, text: string) =>
    `Dialogue: 0,${time(start)},${time(end)},${style},,0,0,0,,${text}`;
  const text = clean(cue.text.trim()).replace(/\r?\n/g, "\\N");

  switch (b.captionAnimation) {
    case "fade":
      return [line(cue.start, cue.end, FADE + text)];
    case "pop":
      return [line(cue.start, cue.end, POP + text)];
    case "none":
      return [line(cue.start, cue.end, text)];
  }

  const words = wordTimes({ ...cue, text: clean(cue.text) });
  return words.map((w, i) => {
    // the last word stays up until the phrase ends
    const end = i === words.length - 1 ? cue.end : w.end;
    if (b.captionAnimation === "single") return line(w.start, end, POP + w.word);
    const parts = words.map((x, k) => {
      if (b.captionAnimation === "highlight") {
        return k === i ? `{\\1c${inline(b.captionHighlight)}}${x.word}{\\1c${inline(b.captionColor)}}` : x.word;
      }
      // word by word: later words are laid out but invisible, so text never jumps
      return k === i + 1 ? HIDE + x.word : x.word;
    });
    return line(w.start, end, SHOW + parts.join(" "));
  });
}

export function buildAss(o: {
  width: number;
  height: number;
  duration: number;
  /** text typed by the user, shown for the whole clip */
  headline: string;
  /** timed speech captions */
  cues: Cue[];
  branding: Branding;
}): string {
  const { width: w, height: h, branding: b } = o;
  // ASS sizes are line heights, about 1.15x the CSS font size used in the preview
  const base = (h * b.captionSize * 1.15) / 100;
  const align: Record<CaptionPosition, number> = { bottom: 2, center: 5, top: 8 };
  const style = (name: string, position: CaptionPosition, size: number) => {
    const outline = Math.max(1, Math.round(size / (b.captionBg ? 30 : 14)));
    // BorderStyle 4 draws one box behind the whole caption; Shadow sets its padding
    const border = b.captionBg ? `4,${outline},${Math.round(size * 0.18)}` : `1,${outline},0`;
    return (
      `Style: ${name},${b.captionFont},${Math.round(size)},${assColor(b.captionColor)},${assColor(b.captionColor)},` +
      `${assColor("#000000")},${assColor(b.captionBgColor, b.captionBg ? b.captionBgOpacity : 0)},` +
      `-1,0,0,0,100,100,0,0,${border},${align[position]},${Math.round(w * 0.07)},${Math.round(w * 0.07)},${Math.round(h * 0.08)},1`
    );
  };

  // when both are present, the typed headline moves out of the way of the speech captions
  const headlinePosition: CaptionPosition = !o.cues.length
    ? b.captionPosition
    : b.captionPosition === "top"
      ? "bottom"
      : "top";
  const speechSize = b.captionAnimation === "single" ? base * 1.8 : base;

  const lines: string[] = [];
  if (o.headline.trim()) {
    const cue = { start: 0, end: o.duration, text: o.headline };
    // word animations make no sense on a title that stays up, so it pops in instead
    const anim = ["none", "fade", "pop"].includes(b.captionAnimation) ? b.captionAnimation : "pop";
    lines.push(...events("Headline", cue, { ...b, captionAnimation: anim }));
  }
  for (const cue of o.cues) lines.push(...events("Speech", cue, b));

  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    style("Speech", b.captionPosition, speechSize),
    style("Headline", headlinePosition, base),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...lines,
    "",
  ].join("\n");
}
