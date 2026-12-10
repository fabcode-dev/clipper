import { SCHEDULE_MAX_DAYS, SCHEDULE_MIN_MINUTES } from "@/lib/types";

/** yyyy-mm-dd in the browser's time zone */
export function localDate(ms: number) {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Up to `count` publish times (unix seconds): each of `times` ("HH:MM") every day
 * from `startDate`, skipping past, too-far-ahead and already taken slots.
 */
export function planSlots(startDate: string, times: string[], count: number, now: number, taken: number[] = []): number[] {
  const [y, m, d] = startDate.split("-").map(Number);
  const sorted = [...new Set(times.filter(Boolean))].sort();
  if (!y || !sorted.length) return [];
  // a few spare minutes so a slot doesn't become too soon while uploading
  const earliest = now + (SCHEDULE_MIN_MINUTES + 10) * 60_000;
  const latest = now + SCHEDULE_MAX_DAYS * 86_400_000 - 3_600_000;
  const used = new Set(taken);
  const out: number[] = [];
  for (let day = 0; out.length < count; day++) {
    if (new Date(y, m - 1, d + day).getTime() > latest) break;
    for (const t of sorted) {
      const [hh, mm] = t.split(":").map(Number);
      const at = new Date(y, m - 1, d + day, hh, mm).getTime();
      if (at >= earliest && at <= latest && !used.has(at / 1000) && out.length < count) out.push(at / 1000);
    }
  }
  return out;
}
