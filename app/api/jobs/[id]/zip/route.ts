import { Readable } from "node:stream";
import { getJob } from "@/lib/server/jobs";
import { filePath, getMeta } from "@/lib/server/store";
import { zipStream, type ZipEntry } from "@/lib/server/zip";

/** All finished clips of a job as one ZIP download. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = getJob(id);
  if (!job) return new Response("Job not found", { status: 404 });

  const entries: ZipEntry[] = [];
  for (const clip of job.clips) {
    const meta = clip.fileId ? await getMeta(clip.fileId) : null;
    if (meta) entries.push({ name: meta.name, path: filePath(meta.id) });
  }
  if (!entries.length) return new Response("No finished clips to download", { status: 404 });

  const stream = Readable.from(zipStream(entries), { objectMode: false });
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="clips.zip"',
    },
  });
}
