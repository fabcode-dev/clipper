import { promises as fs, openAsBlob } from "node:fs";
import os from "node:os";
import path from "node:path";
import { filePath, type FileMeta } from "./store";

const VERSION = process.env.META_GRAPH_VERSION || "v27.0";
// the *_URL overrides exist so the flow can be tested against a local stand-in
const GRAPH = process.env.META_GRAPH_URL || "https://graph.facebook.com";
const VIDEO = process.env.META_GRAPH_URL || "https://graph-video.facebook.com";
const RUPLOAD = process.env.META_RUPLOAD_URL || "https://rupload.facebook.com";
const SCOPES = "pages_show_list,pages_read_engagement,pages_manage_posts";

/** Page tokens are kept in the user's home folder: outside the project, so they can't be committed. */
const TOKEN_FILE = path.join(os.homedir(), ".clipper", "facebook.json");

export interface Page {
  id: string;
  name: string;
  token: string;
}

export class FacebookError extends Error {
  /** true when retrying other clips would fail the same way (rate limit, bad login) */
  constructor(
    message: string,
    readonly stop = false,
  ) {
    super(message);
  }
}

export function appCredentials() {
  const id = process.env.META_APP_ID?.trim();
  const secret = process.env.META_APP_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

function requireCredentials() {
  const c = appCredentials();
  if (!c) throw new FacebookError("Add META_APP_ID and META_APP_SECRET to your .env file and restart the server.", true);
  return c;
}

export async function getPages(): Promise<Page[]> {
  try {
    return JSON.parse(await fs.readFile(TOKEN_FILE, "utf8")).pages ?? [];
  } catch {
    return [];
  }
}

async function savePages(pages: Page[]) {
  await fs.mkdir(path.dirname(TOKEN_FILE), { recursive: true });
  await fs.writeFile(TOKEN_FILE, JSON.stringify({ pages }), { mode: 0o600 });
}

export const disconnect = () => fs.rm(TOKEN_FILE, { force: true });

async function call(url: string, init?: RequestInit) {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(10 * 60_000) });
  } catch {
    throw new FacebookError("Could not reach Facebook. Check your internet connection.");
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || body?.error) {
    const e = body?.error;
    const message = e?.error_user_msg || e?.message || body?.debug_info?.message || `HTTP ${res.status}`;
    if (e?.code === 613 || e?.code === 4 || e?.code === 32) {
      throw new FacebookError(`Facebook rate limit reached: ${message} Schedule the rest later.`, true);
    }
    if (e?.code === 190) throw new FacebookError("Facebook login expired. Disconnect and connect again.", true);
    throw new FacebookError(`Facebook: ${message}`, e?.code === 200);
  }
  return body;
}

export function loginUrl(redirectUri: string, state: string) {
  const { id } = requireCredentials();
  const q = new URLSearchParams({ client_id: id, redirect_uri: redirectUri, state, response_type: "code" });
  // "Facebook Login for Business" apps use a saved configuration instead of a scope list
  const configId = process.env.META_LOGIN_CONFIG_ID?.trim();
  if (configId) q.set("config_id", configId);
  else q.set("scope", SCOPES);
  return `https://www.facebook.com/${VERSION}/dialog/oauth?${q}`;
}

/** Exchanges the login code for long-lived Page tokens and stores them. */
export async function connect(code: string, redirectUri: string): Promise<number> {
  const { id, secret } = requireCredentials();
  const token = async (params: Record<string, string>) =>
    (await call(`${GRAPH}/${VERSION}/oauth/access_token?${new URLSearchParams({ client_id: id, client_secret: secret, ...params })}`))
      .access_token as string;

  const short = await token({ redirect_uri: redirectUri, code });
  const long = await token({ grant_type: "fb_exchange_token", fb_exchange_token: short });

  const pages: Page[] = [];
  let next: string | undefined = `${GRAPH}/${VERSION}/me/accounts?${new URLSearchParams({ fields: "id,name,access_token", limit: "100", access_token: long })}`;
  while (next) {
    const body: { data?: { id: string; name: string; access_token: string }[]; paging?: { next?: string } } = await call(next);
    for (const p of body.data ?? []) pages.push({ id: p.id, name: p.name, token: p.access_token });
    next = body.paging?.next;
  }
  // /me/accounts can leave out Pages managed through a Business portfolio, even when
  // they were ticked at sign-in. The token lists every granted Page id, so fetch the rest.
  const info = await call(
    `${GRAPH}/${VERSION}/debug_token?${new URLSearchParams({ input_token: long, access_token: `${id}|${secret}` })}`,
  ).catch(() => null);
  const granted: string[] = (info?.data?.granular_scopes ?? []).flatMap(
    (s: { scope: string; target_ids?: string[] }) => (s.scope.startsWith("pages_") ? (s.target_ids ?? []) : []),
  );
  for (const pageId of new Set(granted)) {
    if (pages.some((p) => p.id === pageId)) continue;
    const p = await call(
      `${GRAPH}/${VERSION}/${encodeURIComponent(pageId)}?${new URLSearchParams({ fields: "id,name,access_token", access_token: long })}`,
    ).catch(() => null);
    if (p?.access_token) pages.push({ id: p.id, name: p.name, token: p.access_token });
  }

  if (!pages.length) throw new FacebookError("No Facebook Pages found. Sign in with an account that manages a Page, and allow access to it.");
  await savePages(pages);
  return pages.length;
}

/** Reels must be vertical 9:16 and 3-90 seconds; anything else is posted as a normal Page video. */
export function isReel(meta: FileMeta) {
  const { width = 0, height = 1, duration = 0 } = meta;
  return Math.abs(width / height - 9 / 16) < 0.01 && height >= 960 && duration >= 3 && duration <= 90;
}

export async function scheduleVideo(
  page: Page,
  meta: FileMeta,
  publishAt: number,
  title: string,
  description: string,
): Promise<{ id: string; kind: "reel" | "video" }> {
  const file = filePath(meta.id);

  if (!isReel(meta)) {
    const form = new FormData();
    form.set("access_token", page.token);
    form.set("title", title);
    form.set("description", description);
    form.set("published", "false");
    form.set("scheduled_publish_time", String(publishAt));
    form.set("source", await openAsBlob(file, { type: "video/mp4" }), meta.name);
    const body = await call(`${VIDEO}/${VERSION}/${page.id}/videos`, { method: "POST", body: form });
    return { id: String(body.id), kind: "video" };
  }

  // Reels upload in three steps: start, send the bytes, then finish with the schedule
  const reels = `${GRAPH}/${VERSION}/${page.id}/video_reels`;
  const post = (params: Record<string, string>) =>
    call(reels, { method: "POST", body: new URLSearchParams({ ...params, access_token: page.token }) });

  const { video_id: videoId } = await post({ upload_phase: "start" });
  const data = await fs.readFile(file);
  await call(`${RUPLOAD}/video-upload/${VERSION}/${videoId}`, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${page.token}`,
      offset: "0",
      file_size: String(data.length),
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array(data),
  });
  await post({
    upload_phase: "finish",
    video_id: videoId,
    video_state: "SCHEDULED",
    scheduled_publish_time: String(publishAt),
    title,
    description,
  });
  return { id: String(videoId), kind: "reel" };
}
