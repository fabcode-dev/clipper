"use client";
import { useEffect, useState } from "react";
import type { Branding, CaptionPosition } from "@/lib/types";

const SAMPLE = "This is how your captions will look";
const STEP_MS = 350;

function rgba(hex: string, opacity: number) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${opacity / 100})`;
}

/**
 * Browser approximation of the rendered captions. Sizes are in container-height
 * units, so the parent needs `containerType: "size"`.
 */
export default function CaptionOverlay({
  branding: b,
  text = SAMPLE,
  position = b.captionPosition,
  isTitle = false,
  scale = 1,
}: {
  branding: Branding;
  text?: string;
  position?: CaptionPosition;
  /** a typed headline stays up, so it never animates word by word */
  isTitle?: boolean;
  scale?: number;
}) {
  const animation = isTitle && !["none", "fade", "pop"].includes(b.captionAnimation) ? "pop" : b.captionAnimation;
  const words = text.split(/\s+/).filter(Boolean);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), STEP_MS);
    return () => clearInterval(t);
  }, []);

  // replay the animation in a loop, holding the full phrase for a few steps
  const cycle = words.length + 4;
  const word = Math.min(tick % cycle, words.length - 1);
  const replay = Math.floor(tick / cycle);
  const size = b.captionSize * scale * (animation === "single" ? 1.8 : 1);
  const anim = animation === "pop" ? "caption-pop 0.2s ease-out" : animation === "fade" ? "caption-fade 0.5s ease-in" : undefined;

  return (
    <div
      className="pointer-events-none absolute inset-x-0 flex justify-center"
      style={
        position === "top"
          ? { top: "8cqh" }
          : position === "bottom"
            ? { bottom: "8cqh" }
            : { top: "50%", transform: "translateY(-50%)" }
      }
    >
      <div
        key={`${animation}-${replay}-${animation === "single" ? word : ""}`}
        className="whitespace-pre-wrap text-center font-bold leading-tight"
        style={{
          maxWidth: "86cqw",
          fontFamily: `"${b.captionFont}", sans-serif`,
          fontSize: `${size}cqh`,
          color: b.captionColor,
          padding: b.captionBg ? "0.15em 0.35em" : 0,
          background: b.captionBg ? rgba(b.captionBgColor, b.captionBgOpacity) : "transparent",
          WebkitTextStroke: `${b.captionBg ? 0.06 : 0.14}em #000`,
          paintOrder: "stroke fill",
          animation: animation === "single" ? "caption-pop 0.2s ease-out" : anim,
        }}
      >
        {animation === "single"
          ? words[word]
          : animation === "words" || animation === "highlight"
            ? words.map((w, i) => (
                <span
                  key={i}
                  style={{
                    visibility: animation === "words" && i > word ? "hidden" : "visible",
                    color: animation === "highlight" && i === word ? b.captionHighlight : undefined,
                  }}
                >
                  {w}{" "}
                </span>
              ))
            : text}
      </div>
    </div>
  );
}
