/** Must match a redirect URI allowed in the Meta app (localhost is allowed automatically in development mode). */
export function redirectUri(request: Request) {
  return process.env.META_REDIRECT_URI || `${new URL(request.url).origin}/api/facebook/callback`;
}
