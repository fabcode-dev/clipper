"use client";
import type { Branding, Corner, UploadedFile } from "@/lib/types";
import CaptionPanel from "./CaptionPanel";
import Dropzone from "./Dropzone";
import { Label, card } from "./ui";

/** The captions section is hidden for now; set to true to bring it back. */
const SHOW_CAPTIONS: boolean = false;

const corners: { v: Corner; label: string }[] = [
  { v: "tl", label: "↖" },
  { v: "tr", label: "↗" },
  { v: "bl", label: "↙" },
  { v: "br", label: "↘" },
];

export default function BrandingPanel({
  branding,
  onChange,
  logo,
  onLogo,
}: {
  branding: Branding;
  onChange: (b: Branding) => void;
  logo: UploadedFile | null;
  onLogo: (f: UploadedFile | null) => void;
}) {
  const set = <K extends keyof Branding>(k: K, v: Branding[K]) => onChange({ ...branding, [k]: v });

  return (
    <div className={`${card} space-y-5`}>
      <div>
        <h3 className="text-sm font-semibold text-zinc-100">Logo (optional)</h3>
        <p className="text-xs text-zinc-400">PNG with a transparent background works best.</p>
      </div>
      <Dropzone
        kind="image"
        label="Upload logo"
        hint="PNG, JPG or WebP"
        file={logo}
        onFile={(f) => {
          onLogo(f);
          set("logoId", f?.id);
        }}
      />
      {logo && (
        <div className="grid grid-cols-[auto_1fr] items-end gap-x-5 gap-y-3">
          <div>
            <Label>Corner</Label>
            <div className="grid grid-cols-2 gap-1">
              {corners.map((c) => (
                <button
                  key={c.v}
                  type="button"
                  onClick={() => set("logoCorner", c.v)}
                  className={`h-8 w-10 rounded-md border text-base ${
                    branding.logoCorner === c.v
                      ? "border-violet-400 bg-violet-500/30 text-white"
                      : "border-white/10 bg-black/30 text-zinc-300 hover:bg-white/5"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Label>Size · {branding.logoSize}%</Label>
            <input
              type="range"
              min={5}
              max={50}
              value={branding.logoSize}
              onChange={(e) => set("logoSize", Number(e.target.value))}
              className="w-full accent-violet-500"
            />
          </div>
        </div>
      )}

      {SHOW_CAPTIONS && (
        <>
          <hr className="border-white/10" />
          <CaptionPanel branding={branding} onChange={onChange} />
        </>
      )}
    </div>
  );
}
