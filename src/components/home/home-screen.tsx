"use client";

import { ArrowUpRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { getJson } from "@/lib/api";
import { useBoardSignals } from "@/lib/realtime";
import type { BoardSummary, HomeData } from "@/lib/types";
import { ReportControl } from "../report-control";
import { TopBar } from "../top-bar";
import { ContoursArt, StepsArt } from "./artwork";
import { KonuStage } from "./konu-stage";
import { rememberCard, restoreCard } from "./return-point";
import { TaskSearch } from "./task-search";

export function HomeScreen({ initial }: { initial: HomeData }) {
  const [home, setHome] = useState(initial);
  const [stale, setStale] = useState(false);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const next = await getJson<HomeData>("/api/home");
      if (turn === latest.current) {
        setHome(next);
        setStale(false);
      }
    } catch {
      if (turn === latest.current) setStale(true);
    }
  }, []);
  useBoardSignals(refresh);
  useEffect(restoreCard, []);

  const konu = home.boards.filter((b) => b.module === "konu");
  const draperu = home.boards.find((b) => b.module === "draperu")!;
  const landplan = home.boards.find((b) => b.module === "landplan")!;

  return (
    <>
      <TopBar>
        <TaskSearch />
      </TopBar>
      <main id="main" className="mx-auto max-w-[1360px] px-4 pt-6 pb-10 md:px-8 md:pt-7">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">Projects</h1>
          {stale && (
            <p role="status" className="text-sm text-slate">
              Counts may be out of date.{" "}
              <button type="button" className="min-h-8 font-medium text-ink underline underline-offset-4" onClick={refresh}>
                Refresh
              </button>
            </p>
          )}
        </div>
        <div className="grid gap-4 md:grid-cols-[3fr_2fr] md:gap-5">
          <KonuCard boards={konu} timeZone={home.timeZone} />
          <div className="grid gap-4 md:grid-rows-2 md:gap-5">
            <DirectCard board={draperu} color="text-draperu" bar="bg-draperu" art={<StepsArt className="size-full" />} />
            <DirectCard board={landplan} color="text-landplan" bar="bg-landplan" art={<ContoursArt className="size-full" />} />
          </div>
        </div>
      </main>
    </>
  );
}

function Counts({ boards, bar }: { boards: BoardSummary[]; bar: string }) {
  const sum = (key: "open" | "completed" | "total") => boards.reduce((n, b) => n + b[key], 0);
  const total = sum("total");
  if (total === 0) return <p className="text-slate">No tasks yet</p>;
  return (
    <div className="text-slate tabular-nums">
      <p>
        <span className="font-medium text-ink">{sum("open")} open</span>
        <span className="mx-2 inline-block h-3 w-px bg-line" aria-hidden />
        {sum("completed")} of {total} completed
      </p>
      <div aria-hidden className="mt-2 h-1 w-32 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${(sum("completed") / total) * 100}%` }} />
      </div>
    </div>
  );
}

function KonuCard({ boards, timeZone }: { boards: BoardSummary[]; timeZone: string }) {
  const pathname = usePathname();
  const listId = useId();
  // The URL follows in a transition, so the card responds to the click first.
  const [expanded, setExpanded] = useState(pathname === "/konu");
  const [seenPath, setSeenPath] = useState(pathname);
  if (pathname !== seenPath) {
    setSeenPath(pathname);
    setExpanded(pathname === "/konu");
  }

  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    window.history.pushState(null, "", next ? "/konu" : "/");
  };

  return (
    <section
      aria-labelledby="konu-heading"
      className={`relative flex flex-col rounded-card border border-line bg-white p-5 shadow-card transition-colors duration-150 md:p-6 ${expanded ? "" : "hover:border-konu"}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="konu-heading" className="text-2xl leading-tight font-semibold tracking-tight text-konu">
            KONU
          </h2>
          <div className="mt-1.5">
            <Counts boards={boards} bar="bg-konu" />
          </div>
        </div>
        <button
          type="button"
          data-return="konu"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={toggle}
          // While collapsed, the whole card is the click target.
          className={`btn border border-konu bg-white text-konu hover:bg-konu-soft ${expanded ? "" : "after:absolute after:inset-0 after:rounded-card"}`}
        >
          {expanded ? "Hide boards" : "View 6 boards"}
          <ChevronDown aria-hidden className={`size-4 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
        </button>
      </div>
      <KonuStage id={listId} boards={boards} expanded={expanded} />
      <div className="relative z-[2] mt-auto pt-4">
        <ReportControl boards={boards} timeZone={timeZone} />
      </div>
    </section>
  );
}

function DirectCard({ board, color, bar, art }: { board: BoardSummary; color: string; bar: string; art: React.ReactNode }) {
  return (
    <Link
      href={board.path}
      data-return={board.slug}
      onClick={() => rememberCard(board.slug)}
      className={`group flex min-h-52 overflow-hidden rounded-card border border-line bg-white shadow-card transition-colors duration-150 hover:border-current ${color}`}
    >
      <div className="flex min-w-0 flex-1 flex-col p-5 md:p-6">
        <h2 className="text-2xl leading-tight font-semibold tracking-tight">{board.name}</h2>
        <div className="mt-1.5">
          <Counts boards={[board]} bar={bar} />
        </div>
        <span className="mt-auto flex items-center gap-1.5 pt-6 font-medium">
          Open board
          <ArrowUpRight aria-hidden className="size-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </div>
      <div className="w-[38%] shrink-0 lg:w-[42%]">{art}</div>
    </Link>
  );
}
