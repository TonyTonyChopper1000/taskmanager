"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { getJson, messageOf } from "@/lib/api";
import { STATUS_LABEL, type SearchHit } from "@/lib/types";
import { StatusIcon } from "../status";

type Results = { query: string; hits: SearchHit[]; error: string | null };

/** Searches every board. Results name the board they belong to. */
export function TaskSearch() {
  const router = useRouter();
  const id = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [results, setResults] = useState<Results | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const q = query.trim();

  useEffect(() => {
    if (!q) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const hits = await getJson<SearchHit[]>(`/api/search?q=${encodeURIComponent(q)}`);
        if (!stale) setResults({ query: q, hits, error: null });
      } catch (error) {
        if (!stale) setResults({ query: q, hits: [], error: `${messageOf(error)} Edit the search to try again.` });
      }
    }, 180);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q]);

  const current = results?.query === q ? results : null;
  const hits = current?.hits ?? [];
  const show = open && q.length > 0;
  const go = (hit: SearchHit) => {
    setOpen(false);
    router.push(`${hit.boardPath}?task=${hit.id}`);
  };

  return (
    <div
      ref={root}
      role="search"
      className="relative w-full max-w-md"
      onBlur={(e) => {
        if (!root.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate" />
      <input
        type="search"
        role="combobox"
        aria-label="Search all tasks"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-activedescendant={active >= 0 && hits[active] ? `${id}-${active}` : undefined}
        placeholder="Search all tasks"
        className="field pl-9"
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(-1);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") return setOpen(false);
          if (e.key === "Enter" && hits.length > 0) return go(hits[Math.max(active, 0)]);
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          setOpen(true);
          if (hits.length > 0) setActive((a) => (e.key === "ArrowDown" ? (a + 1) % hits.length : (a <= 0 ? hits.length : a) - 1));
        }}
      />
      {show && (
        <div className="menu absolute inset-x-0 top-full mt-2 max-h-[60vh] overflow-y-auto">
          <ul id={`${id}-list`} role="listbox" aria-label="Matching tasks">
            {hits.map((hit, i) => (
              <li
                key={hit.id}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === active}
                className={`flex cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-column-todo ${i === active ? "bg-column-todo" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(hit)}
              >
                <StatusIcon status={hit.status} className="mt-1 size-4" />
                <span className="min-w-0">
                  <span className="line-clamp-2 break-words">{hit.title}</span>
                  <span className="block text-sm text-slate">
                    {hit.trail}, {STATUS_LABEL[hit.status]}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p role="status" className={hits.length > 0 ? "sr-only" : `px-2.5 py-2 ${current?.error ? "text-rose" : "text-slate"}`}>
            {!current ? "Searching…" : (current.error ?? (hits.length ? `${hits.length} matching tasks` : `No tasks match “${q}”.`))}
          </p>
        </div>
      )}
    </div>
  );
}
