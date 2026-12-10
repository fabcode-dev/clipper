import { FacebookError, getPages, scheduleVideo } from "@/lib/server/facebook";
import { getMeta, writeMeta } from "@/lib/server/store";
import { SCHEDULE_MAX_DAYS, SCHEDULE_MIN_MINUTES } from "@/lib/types";

const fail = (error: string, status: number, stop = false) => Response.json({ error, stop }, { status });

/** Uploads one clip to a Page, to be published at `publishAt` (unix seconds). */
export async function POST(request: Request) {
  // requiring JSON stops other websites from posting here with a plain form
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("Expected JSON", 415);
  const body = await request.json().catch(() => null);

  const meta = await getMeta(typeof body?.fileId === "string" ? body.fileId : "");
  if (!meta || meta.kind !== "output") return fail("Clip not found (clips are deleted after 24 hours)", 404);
  const page = (await getPages()).find((p) => p.id === body.pageId);
  if (!page) return fail("Facebook Page not connected", 400, true);

  const publishAt = Math.floor(Number(body.publishAt));
  const ahead = publishAt - Date.now() / 1000;
  if (!(ahead > SCHEDULE_MIN_MINUTES * 60 && ahead < SCHEDULE_MAX_DAYS * 86400)) {
    return fail(`Time must be between ${SCHEDULE_MIN_MINUTES} minutes and ${SCHEDULE_MAX_DAYS} days from now`, 400);
  }
  if (meta.facebook?.some((f) => f.pageId === page.id)) return fail("Already scheduled on this Page", 409);

  const title = meta.social?.title ?? "";
  const description = meta.social?.facebook || title;
  try {
    const { id, kind } = await scheduleVideo(page, meta, publishAt, title, description);
    const post = { pageId: page.id, pageName: page.name, publishAt, postId: id, kind };
    // re-read: the text may have been edited while the video was uploading
    const latest = (await getMeta(meta.id)) ?? meta;
    await writeMeta({ ...latest, facebook: [...(latest.facebook ?? []), post] });
    return Response.json({ post });
  } catch (e) {
    if (e instanceof FacebookError) return fail(e.message, 502, e.stop);
    console.error("facebook scheduling failed", e);
    return fail("Could not schedule this clip", 500);
  }
}
