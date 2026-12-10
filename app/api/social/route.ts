import { generateSocial, GeminiError } from "@/lib/server/gemini";
import { getMeta, writeMeta } from "@/lib/server/store";
import type { SocialMeta } from "@/lib/types";

const fail = (error: string, status: number) => Response.json({ error }, { status });
const outputMeta = async (id: unknown) => {
  const meta = await getMeta(typeof id === "string" ? id : "");
  return meta?.kind === "output" ? meta : null;
};

/** Returns saved text for a clip (or null) and where it has been scheduled. */
export async function GET(request: Request) {
  const meta = await outputMeta(new URL(request.url).searchParams.get("fileId"));
  if (!meta) return fail("Clip not found", 404);
  return Response.json({ social: meta.social ?? null, facebook: meta.facebook ?? [] });
}

/** Generates (or regenerates) title, description, tags and captions with Gemini. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const meta = await outputMeta(body?.fileId);
  if (!meta) return fail("Clip not found", 404);

  const language = typeof body.language === "string" ? body.language.slice(0, 40) : "English";
  const notes = typeof body.notes === "string" ? body.notes.slice(0, 1000) : "";
  try {
    const social = await generateSocial(meta.id, language, notes);
    await writeMeta({ ...((await getMeta(meta.id)) ?? meta), social });
    return Response.json({ social });
  } catch (e) {
    if (e instanceof GeminiError) return fail(e.message, 502);
    console.error("social generation failed", e);
    return fail("Could not generate text for this clip", 500);
  }
}

/** Saves the user's edits. */
export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const meta = await outputMeta(body?.fileId);
  if (!meta) return fail("Clip not found", 404);
  const s = body.social ?? {};
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const social: SocialMeta = {
    title: str(s.title, 255),
    description: str(s.description, 5000),
    tags: Array.isArray(s.tags) ? s.tags.slice(0, 50).map((t: unknown) => str(t, 100)).filter(Boolean) : [],
    instagram: str(s.instagram, 2200),
    facebook: str(s.facebook, 5000),
  };
  await writeMeta({ ...meta, social });
  return Response.json({ social });
}
