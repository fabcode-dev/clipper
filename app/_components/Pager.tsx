"use client";
import { useState } from "react";
import { btn } from "./ui";

export const PAGE_SIZE = 24;

/** Client-side paging so long clip lists never put hundreds of rows (and videos) on screen. */
export function usePager<T>(items: T[]) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const offset = current * PAGE_SIZE;
  return {
    visible: items.slice(offset, offset + PAGE_SIZE),
    offset,
    page: current,
    pages,
    total: items.length,
    setPage,
    /** show the page that holds the item at `index` */
    goToItem: (index: number) => setPage(Math.floor(index / PAGE_SIZE)),
  };
}

export default function Pager({
  page,
  pages,
  offset,
  total,
  setPage,
}: {
  page: number;
  pages: number;
  offset: number;
  total: number;
  setPage: (p: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Clip pages" className="flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-300">
      <span className="text-xs text-zinc-400">
        Clips {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
      </span>
      <div className="flex items-center gap-1.5">
        <button type="button" className={btn} disabled={page === 0} onClick={() => setPage(page - 1)}>
          ‹ Prev
        </button>
        <select
          aria-label="Page"
          className="rounded-lg border border-white/10 bg-black/40 px-2 py-1.5 text-sm text-zinc-100"
          value={page}
          onChange={(e) => setPage(Number(e.target.value))}
        >
          {Array.from({ length: pages }, (_, i) => (
            <option key={i} value={i}>
              Page {i + 1} of {pages}
            </option>
          ))}
        </select>
        <button type="button" className={btn} disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
          Next ›
        </button>
      </div>
    </nav>
  );
}
