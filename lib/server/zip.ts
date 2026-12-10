import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { crc32 } from "node:zlib";

export interface ZipEntry {
  name: string;
  path: string;
}

const MAX32 = 0xffffffff;

/** little-endian record from [byteLength, value] pairs */
function record(...fields: [2 | 4 | 8, number][]) {
  const buf = Buffer.alloc(fields.reduce((n, [len]) => n + len, 0));
  let at = 0;
  for (const [len, value] of fields) {
    if (len === 2) buf.writeUInt16LE(value, at);
    else if (len === 4) buf.writeUInt32LE(value, at);
    else buf.writeBigUInt64LE(BigInt(value), at);
    at += len;
  }
  return buf;
}

/**
 * Streams a ZIP without compression (MP4s don't shrink), so nothing is buffered.
 * Uses ZIP64 once the archive passes 4 GB. Each file must itself be under 4 GB.
 * `limit` exists so the ZIP64 path can be tested with small files.
 */
export async function* zipStream(entries: ZipEntry[], limit = MAX32): AsyncGenerator<Buffer> {
  const directory: Buffer[] = [];
  let offset = 0;
  // fixed timestamp fields in DOS format
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const { size } = await stat(entry.path);
    // the header comes before the data, so the checksum needs a first pass
    let crc = 0;
    for await (const chunk of createReadStream(entry.path)) crc = crc32(chunk, crc);

    const header = record(
      [4, 0x04034b50], [2, 20], [2, 0x0800], [2, 0], [2, time], [2, date],
      [4, crc], [4, size], [4, size], [2, name.length], [2, 0],
    );
    yield header;
    yield name;
    for await (const chunk of createReadStream(entry.path)) yield chunk as Buffer;

    const big = offset >= limit;
    const extra = big ? record([2, 1], [2, 8], [8, offset]) : Buffer.alloc(0);
    directory.push(
      Buffer.concat([
        record(
          [4, 0x02014b50], [2, 45], [2, big ? 45 : 20], [2, 0x0800], [2, 0], [2, time], [2, date],
          [4, crc], [4, size], [4, size], [2, name.length], [2, extra.length], [2, 0],
          [2, 0], [2, 0], [4, 0], [4, big ? MAX32 : offset],
        ),
        name,
        extra,
      ]),
    );
    offset += header.length + name.length + size;
  }

  const central = Buffer.concat(directory);
  yield central;
  const big = offset >= limit;
  if (big) {
    // ZIP64 end of central directory, then its locator
    yield record(
      [4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0],
      [8, entries.length], [8, entries.length], [8, central.length], [8, offset],
    );
    yield record([4, 0x07064b50], [4, 0], [8, offset + central.length], [4, 1]);
  }
  yield record(
    [4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length],
    [4, central.length], [4, big ? MAX32 : offset], [2, 0],
  );
}
