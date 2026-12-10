import { connect, FacebookError } from "@/lib/server/facebook";
import { redirectUri } from "../redirect";

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function page(message: string, status = 200) {
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>Clipper</title>` +
      `<body style="font-family:sans-serif;background:#09090b;color:#f4f4f5;padding:3rem;text-align:center">` +
      `<p>${escape(message)}</p><p>You can close this tab and go back to Clipper.</p>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const expected = /(?:^|;\s*)fb_state=([^;]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
  if (!expected || q.get("state") !== expected) return page("Login could not be verified. Start again from Clipper.", 400);
  const code = q.get("code");
  if (!code) return page(q.get("error_description") ?? "Facebook login was cancelled.", 400);
  try {
    const count = await connect(code, redirectUri(request));
    return page(`Facebook connected: ${count} Page${count === 1 ? "" : "s"} found.`);
  } catch (e) {
    if (!(e instanceof FacebookError)) console.error("facebook login failed", e);
    return page(e instanceof Error ? e.message : "Facebook login failed", 400);
  }
}
