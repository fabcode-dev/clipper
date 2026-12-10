import { randomUUID } from "node:crypto";
import { loginUrl } from "@/lib/server/facebook";
import { redirectUri } from "../redirect";

export async function GET(request: Request) {
  const uri = redirectUri(request);
  const state = randomUUID();
  try {
    return new Response(null, {
      status: 302,
      headers: {
        Location: loginUrl(uri, state),
        "Set-Cookie": `fb_state=${state}; Path=/api/facebook; HttpOnly; SameSite=Lax; Max-Age=600`,
      },
    });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Could not start Facebook login", { status: 400 });
  }
}
