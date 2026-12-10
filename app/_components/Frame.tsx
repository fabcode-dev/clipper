"use client";
import type { Branding } from "@/lib/types";
import { fileUrl } from "../_lib/format";
import CaptionOverlay from "./CaptionOverlay";

/**
 * A fixed-aspect "canvas" showing the output framing with the logo and caption
 * overlaid. Sizes use container units so the preview matches the rendered result.
 */
export default function Frame({
  ratio,
  branding,
  caption,
  children,
}: {
  ratio: number;
  branding: Branding;
  caption?: string;
  children: React.ReactNode;
}) {
  const b = branding;
  const title = caption?.trim();
  // with speech captions on, a typed headline moves out of their way (same rule as the renderer)
  const titlePosition = !b.autoCaptions ? b.captionPosition : b.captionPosition === "top" ? "bottom" : "top";
  return (
    <div
      className="relative mx-auto overflow-hidden rounded-xl bg-black ring-1 ring-white/10"
      style={{ aspectRatio: ratio, width: `min(100%, calc(60vh * ${ratio}))`, containerType: "size" }}
    >
      {children}
      {b.logoId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={fileUrl(b.logoId)}
          alt="logo"
          className="pointer-events-none absolute"
          style={{
            width: `${b.logoSize}cqw`,
            ...(b.logoCorner[0] === "t" ? { top: "4cqw" } : { bottom: "4cqw" }),
            ...(b.logoCorner[1] === "l" ? { left: "4cqw" } : { right: "4cqw" }),
          }}
        />
      )}
      {title && <CaptionOverlay branding={b} text={title} position={titlePosition} isTitle />}
      {b.autoCaptions && <CaptionOverlay branding={b} />}
    </div>
  );
}
