"use client";
import {
  CAPTION_ANIMATIONS,
  CAPTION_FONTS,
  CAPTION_LANGUAGES,
  type Branding,
  type CaptionPosition,
} from "@/lib/types";
import CaptionOverlay from "./CaptionOverlay";
import { field, Label, Segmented } from "./ui";

const swatch = "h-8 w-12 cursor-pointer rounded border border-white/10 bg-transparent";

export default function CaptionPanel({
  branding: b,
  onChange,
}: {
  branding: Branding;
  onChange: (b: Branding) => void;
}) {
  const set = <K extends keyof Branding>(k: K, v: Branding[K]) => onChange({ ...b, [k]: v });

  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-zinc-100">Captions</h3>
        <label className="mt-2 flex cursor-pointer items-start gap-2 text-sm text-zinc-100">
          <input
            type="checkbox"
            checked={b.autoCaptions}
            onChange={(e) => set("autoCaptions", e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-violet-500"
          />
          Add captions from speech
        </label>
        <p className="mt-1 text-xs text-zinc-400">
          {b.autoCaptions
            ? "Gemini listens to each clip and writes timed captions. The clip's audio is sent to Google."
            : "Or type your own text in the Caption box of any clip. The style below applies to both."}
        </p>
      </div>

      {b.autoCaptions && (
        <div>
          <Label>Caption language</Label>
          <select className={field} value={b.captionLanguage} onChange={(e) => set("captionLanguage", e.target.value)}>
            {CAPTION_LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
      )}

      <div>
        <Label>Style preview</Label>
        <div
          className="relative h-32 overflow-hidden rounded-lg bg-gradient-to-br from-sky-700 via-slate-600 to-amber-700"
          style={{ containerType: "size" }}
        >
          <CaptionOverlay branding={b} position="center" scale={2.8} />
        </div>
      </div>

      <div>
        <Label>Animation</Label>
        <div className="grid grid-cols-2 gap-1.5">
          {CAPTION_ANIMATIONS.map((a) => (
            <button
              key={a.value}
              type="button"
              aria-pressed={b.captionAnimation === a.value}
              onClick={() => set("captionAnimation", a.value)}
              className={`rounded-lg border px-2 py-1.5 text-sm transition ${
                b.captionAnimation === a.value
                  ? "border-violet-400 bg-violet-500/30 text-white"
                  : "border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <Label>Font</Label>
        <select className={field} value={b.captionFont} onChange={(e) => set("captionFont", e.target.value)}>
          {CAPTION_FONTS.map((f) => (
            <option key={f} style={{ fontFamily: f }}>
              {f}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-4">
        <div>
          <Label>Text color</Label>
          <input type="color" className={swatch} value={b.captionColor} onChange={(e) => set("captionColor", e.target.value)} />
        </div>
        {b.captionAnimation === "highlight" && (
          <div>
            <Label>Highlight</Label>
            <input
              type="color"
              className={swatch}
              value={b.captionHighlight}
              onChange={(e) => set("captionHighlight", e.target.value)}
            />
          </div>
        )}
      </div>

      <div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-100">
          <input
            type="checkbox"
            checked={b.captionBg}
            onChange={(e) => set("captionBg", e.target.checked)}
            className="h-4 w-4 accent-violet-500"
          />
          Background box
        </label>
        {b.captionBg && (
          <div className="mt-2 grid grid-cols-[auto_1fr] items-end gap-4">
            <input
              type="color"
              aria-label="Background color"
              className={swatch}
              value={b.captionBgColor}
              onChange={(e) => set("captionBgColor", e.target.value)}
            />
            <div>
              <Label>Opacity · {b.captionBgOpacity}%</Label>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={b.captionBgOpacity}
                onChange={(e) => set("captionBgOpacity", Number(e.target.value))}
                className="w-full accent-violet-500"
              />
            </div>
          </div>
        )}
      </div>

      <div>
        <Label>Position</Label>
        <Segmented<CaptionPosition>
          value={b.captionPosition}
          onChange={(v) => set("captionPosition", v)}
          options={[
            { value: "top", label: "Top" },
            { value: "center", label: "Middle" },
            { value: "bottom", label: "Bottom" },
          ]}
        />
      </div>
      <div>
        <Label>Size · {b.captionSize}%</Label>
        <input
          type="range"
          min={2}
          max={10}
          step={0.5}
          value={b.captionSize}
          onChange={(e) => set("captionSize", Number(e.target.value))}
          className="w-full accent-violet-500"
        />
      </div>
    </div>
  );
}
