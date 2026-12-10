import { appCredentials, disconnect, getPages } from "@/lib/server/facebook";

/** Connection status. Page tokens never leave the server. */
export async function GET(request: Request) {
  void request.url; // always run at request time
  const pages = await getPages();
  return Response.json({
    configured: !!appCredentials(),
    pages: pages.map((p) => ({ id: p.id, name: p.name })),
  });
}

export async function DELETE() {
  await disconnect();
  return Response.json({ ok: true });
}
