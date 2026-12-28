import { formatDay, formatRange, formatTimestamp, weekday } from "@/lib/dates";
import { linkLabel } from "@/lib/links";
import { PRIORITY_LABEL, STATUS_LABEL, WORK_TYPE_LABEL, type WorkType } from "@/lib/types";
import type { ReportData } from "./queries";

type Completed = ReportData["completed"][number];

export type ReportRow = Record<WorkType, number> & { name: string; total: number };
export type ReportItem = { taskId: string; path: string; title: string; type: string; outcome: string | null };
export type Report = {
  fileName: string;
  title: string;
  accent: string;
  meta: [label: string, value: string][];
  overview: string;
  outlook: string;
  highlights: (ReportItem & { board: string })[];
  moreFeatures: number;
  /** Set when nothing completed; says whether that is a real zero or missing history. */
  emptyMessage: string | null;
  historyNote: string | null;
  rows: ReportRow[];
  totals: ReportRow;
  days: { heading: string; count: number; boards: { name: string; repository: ReportLink | null; items: ReportItem[] }[] }[];
  started: ReportEntry[];
  reopened: ReportEntry[];
  undated: ReportEntry[];
  next: { asOf: string; groups: { heading: string; items: NextItem[]; more: number }[] };
  links: { board: string; links: ReportLink[] }[];
};
export type ReportLink = { kind: "Repository" | "Source"; label: string; url: string };
export type ReportEntry = { path: string; title: string; detail: string };
export type NextItem = ReportEntry & { note: string | null; overdue: boolean };

const ACCENT = { konu: "#5B3CC4", draperu: "#1D4ED8", landplan: "#0F766E" };
const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
const KONU_BOARDS = 6;
const HIGHLIGHTS = 3;
const QUEUE_LIMIT = 15;

const plural = (n: number, one: string, many = `${one}s`) => `${n}\u00A0${n === 1 ? one : many}`; /* keeps the number and noun on one line */

function list(parts: string[]) {
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** The first sentence or so of a description, enough to say what a task is about. */
export function brief(text: string, limit = 180): string | null {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return null;
  const sentence = /^.{20,}?[.!?](?=\s|$)/.exec(flat)?.[0] ?? flat;
  if (sentence.length <= limit) return sentence;
  return `${sentence.slice(0, limit).replace(/\s+\S*$/, "")}…`;
}

/** Most important first: priority, then the newest completion. */
export function byImportance(a: Completed, b: Completed) {
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || (a.completed_at < b.completed_at ? 1 : a.completed_at > b.completed_at ? -1 : 0);
}

/** Every section of the report derives from this one dataset, so totals always reconcile. */
export function buildReport(data: ReportData, from: string, to: string): Report {
  const boards = new Map(data.boards.map((b) => [b.id, { ...b, path: b.module === "konu" ? `/konu/${b.slug}` : `/${b.slug}` }]));
  const single = data.boards.length === 1;
  const subject = single ? data.boards[0].name : "KONU";
  const board = (id: string) => boards.get(id)!;
  const taskPath = (boardId: string, taskId: string) => `${board(boardId).path}?task=${taskId}`;
  const item = (c: Completed): ReportItem => ({
    taskId: c.task_id,
    path: taskPath(c.board_id, c.task_id),
    title: c.title,
    type: WORK_TYPE_LABEL[c.work_type],
    outcome: c.outcome,
  });

  const rows: ReportRow[] = data.boards.map((b) => {
    const done = data.completed.filter((c) => c.board_id === b.id);
    const of = (type: WorkType) => done.filter((c) => c.work_type === type).length;
    return { name: b.name, feature: of("feature"), improvement: of("improvement"), bug_fix: of("bug_fix"), other: of("other"), total: done.length };
  });
  const sum = (key: Exclude<keyof ReportRow, "name">) => rows.reduce((n, r) => n + r[key], 0);
  const totals: ReportRow = {
    name: "Total",
    feature: sum("feature"),
    improvement: sum("improvement"),
    bug_fix: sum("bug_fix"),
    other: sum("other"),
    total: sum("total"),
  };

  const features = data.completed.filter((c) => c.work_type === "feature").sort(byImportance);
  const when = from === to ? `on ${formatDay(from, true)}` : `from ${formatRange(from, to)}`;
  const kinds = [
    totals.feature && plural(totals.feature, "feature"),
    totals.improvement && plural(totals.improvement, "improvement"),
    totals.bug_fix && plural(totals.bug_fix, "bug fix", "bug fixes"),
    totals.other && plural(totals.other, "other item"),
  ].filter((x): x is string => Boolean(x));
  const activeBoards = rows.filter((r) => r.total > 0).length;
  const working = data.upcoming.filter((u) => u.status === "in_progress");
  const queued = data.upcoming.filter((u) => u.status === "not_started");
  const isOverdue = (u: { due_date: string | null }) => u.due_date !== null && u.due_date < data.today;
  const overdue = data.upcoming.filter(isOverdue).length;
  const overview =
    `The team finished ${plural(totals.total, "item")} ${when}` + (single ? "" : ` across ${plural(activeBoards, "board")}`) + `: ${list(kinds)}.`;
  const moved = [
    data.added && `${plural(data.added, "new task was", "new tasks were")} added`,
    data.started.length && `${plural(data.started.length, "task")} moved into progress`,
    data.reopened.length && `${plural(data.reopened.length, "finished task was", "finished tasks were")} reopened`,
  ].filter((x): x is string => Boolean(x));
  const outlook =
    (moved.length ? `In the same period, ${list(moved)}. ` : "") +
    (data.upcoming.length === 0
      ? "Nothing is waiting right now."
      : `Right now ${plural(working.length, "task is", "tasks are")} in progress and ${queued.length} ${queued.length === 1 ? "is" : "are"} up next` +
        (overdue ? `. ${plural(overdue, "task is", "tasks are")} past the due date.` : ", with nothing overdue."));

  const linksOf = (b: ReportData["boards"][number]): ReportLink[] => [
    ...(b.repository_url ? [{ kind: "Repository" as const, label: linkLabel(b.repository_url, "repository"), url: b.repository_url }] : []),
    ...(b.source_url ? [{ kind: "Source" as const, label: linkLabel(b.source_url, "source"), url: b.source_url }] : []),
  ];
  const next = (u: ReportData["upcoming"][number]): NextItem => ({
    path: taskPath(u.board_id, u.task_id),
    title: u.title,
    note: u.outcome ?? brief(u.description),
    overdue: isOverdue(u),
    detail: [
      single ? null : board(u.board_id).name,
      `${PRIORITY_LABEL[u.priority]} priority`,
      u.assignee ? `Owner: ${u.assignee}` : "No owner yet",
      u.due_date ? `${isOverdue(u) ? "Overdue, was due" : "Due"} ${formatDay(u.due_date, true)}` : "No due date",
    ]
      .filter(Boolean)
      .join("  |  "),
  });

  const start = formatDay(data.history_start_date, true);
  let emptyMessage: string | null = null;
  let historyNote: string | null = null;
  if (data.history_missing) {
    emptyMessage = `No history is available for this period. Reliable history starts on ${start}, so completed work before then can’t be reported.`;
  } else {
    if (totals.total === 0) emptyMessage = "No completed work recorded for this period.";
    if (data.history_partial) {
      historyNote = `Reliable history starts on ${formatTimestamp(data.history_started_at, data.time_zone)}. Work completed before then isn’t included.`;
    }
  }

  const days: Report["days"] = [];
  for (const date of [...new Set(data.completed.map((c) => c.local_date))].sort().reverse()) {
    const onDay = data.completed.filter((c) => c.local_date === date);
    days.push({
      heading: `${weekday(date)}, ${formatDay(date, true)}`,
      count: onDay.length,
      boards: data.boards
        .map((b) => ({
          name: b.name,
          repository: linksOf(b).find((l) => l.kind === "Repository") ?? null,
          items: onDay.filter((c) => c.board_id === b.id).map(item),
        }))
        .filter((b) => b.items.length > 0),
    });
  }

  return {
    fileName: `${subject.replace(/\s+/g, "-")}-Progress-${from}-to-${to}.pdf`,
    title: `${subject} progress`,
    accent: ACCENT[data.boards[0].module],
    meta: [
      ["Dates", formatRange(from, to)],
      ["Generated", `${formatTimestamp(data.generated_at, data.time_zone)} (${data.time_zone})`],
      ...(single
        ? []
        : ([
            [
              "Boards",
              data.boards.length === KONU_BOARDS ? "All 6 KONU boards" : `${data.boards.length} of 6: ${data.boards.map((b) => b.name).join(", ")}`,
            ],
          ] as [string, string][])),
    ],
    overview,
    outlook,
    highlights: features.slice(0, HIGHLIGHTS).map((c) => ({ ...item(c), board: board(c.board_id).name })),
    moreFeatures: Math.max(0, features.length - HIGHLIGHTS),
    emptyMessage,
    historyNote,
    rows,
    totals,
    days,
    started: data.started.map((e) => ({
      path: taskPath(e.board_id, e.task_id),
      title: e.title,
      detail: `${board(e.board_id).name}. Started ${formatDay(e.local_date)}.`,
    })),
    reopened: data.reopened.map((r) => ({
      path: taskPath(r.board_id, r.task_id),
      title: r.title,
      detail: `${board(r.board_id).name}. Reopened ${formatDay(r.local_date)}, now ${STATUS_LABEL[r.status]}.`,
    })),
    undated: data.undated.map((u) => ({
      path: taskPath(u.board_id, u.task_id),
      title: u.title,
      detail: `${board(u.board_id).name}. Completion date unknown.`,
    })),
    next: {
      asOf: formatTimestamp(data.generated_at, data.time_zone),
      groups: [
        { heading: "In progress now", items: working.map(next), more: 0 },
        { heading: "Up next", items: queued.slice(0, QUEUE_LIMIT).map(next), more: Math.max(0, queued.length - QUEUE_LIMIT) },
      ].filter((g) => g.items.length > 0),
    },
    links: data.boards.map((b) => ({ board: b.name, links: linksOf(b) })).filter((b) => b.links.length > 0),
  };
}
