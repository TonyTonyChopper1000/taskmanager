"use client";

import {
  closestCenter,
  closestCorners,
  defaultDropAnimation,
  DndContext,
  DragOverlay,
  KeyboardCode,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragOverEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { ChevronRight, Plus, Search } from "lucide-react";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { resolveBefore, stepBefore } from "@/lib/board-ops";
import { todayIn } from "@/lib/dates";
import { PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, STATUSES, type BoardData, type Status, type Task } from "@/lib/types";
import { useMe } from "../identity";
import { ReportControl } from "../report-control";
import { StatusIcon } from "../status";
import { useToast } from "../toasts";
import { TopBar } from "../top-bar";
import { BoardLinks } from "./board-links";
import { Column } from "./column";
import { QuickEdit } from "./quick-edit";
import { DragPreview, SortableCard } from "./task-card";
import { TaskDrawer } from "./task-drawer";
import { useBoard } from "./use-board";

const isStatus = (id: unknown): id is Status => STATUSES.includes(id as Status);

/** Pointers use what they are over; keyboards and gaps fall back to distance. */
const collisions: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  if (within.length === 0) return args.pointerCoordinates ? closestCenter(args) : closestCorners(args);
  const card = within.filter((c) => !isStatus(c.id));
  return card.length > 0 ? card : within;
};

/** Left and right change column; up and down reorder. */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const step = event.code === KeyboardCode.Right ? 1 : event.code === KeyboardCode.Left ? -1 : 0;
  if (!step) return sortableKeyboardCoordinates(event, args);
  event.preventDefault();
  const { droppableRects, collisionRect } = args.context;
  if (!collisionRect) return;
  const middle = collisionRect.left + collisionRect.width / 2;
  const at = STATUSES.findIndex((s) => {
    const r = droppableRects.get(s);
    return r && middle >= r.left && middle <= r.right;
  });
  const target = STATUSES[at + step] && droppableRects.get(STATUSES[at + step]);
  return target ? { x: target.left + 10, y: Math.max(target.top + 54, args.currentCoordinates.y) } : undefined;
};

type Columns = Record<Status, string[]>;

export function BoardScreen({ initial }: { initial: BoardData }) {
  const board = useBoard(initial);
  const { tasks, people, timeZone } = board;
  const me = useMe();
  const toast = useToast();
  const still = useReducedMotion();
  const dndId = useId();
  const today = todayIn(timeZone);

  // ---- Filters: local to this board, untouched by opening a task
  const [query, setQuery] = useState("");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState("");
  const filtered = Boolean(query.trim() || assignee || priority);
  const clearFilters = () => (setQuery(""), setAssignee(""), setPriority(""));

  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = tasks.filter(
      (t) =>
        (!q || t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)) &&
        (!assignee || (assignee === "none" ? !t.assignee_id : t.assignee_id === assignee)) &&
        (!priority || t.priority === priority),
    );
    return Object.fromEntries(STATUSES.map((s) => [s, shown.filter((t) => t.status === s).map((t) => t.id)])) as Columns;
  }, [tasks, query, assignee, priority]);
  const names = useMemo(() => new Map(people.map((p) => [p.id, p.name])), [people]);

  // ---- Adding
  const [phoneStatus, setPhoneStatus] = useState<Status>("not_started");
  const [composer, setComposer] = useState<{ status: Status; request: number } | null>(null);
  const compose = (status: Status) => {
    setPhoneStatus(status);
    setComposer((c) => ({ status, request: (c?.request ?? 0) + 1 }));
  };

  // ---- Dragging. While a card is held, `drag` shows where it would land.
  const [drag, setDrag] = useState<{ id: string; columns: Columns } | null>(null);
  const columns = drag?.columns ?? visible;
  const columnOf = (id: unknown, from = columns) => (isStatus(id) ? id : STATUSES.find((s) => from[s].includes(String(id))));
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short hold separates dragging from scrolling the page.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  );

  const preview = ({ active, over }: Pick<DragOverEvent, "active" | "over">, from: Columns): Columns => {
    const source = columnOf(active.id, from);
    const target = over && columnOf(over.id, from);
    if (!over || !source || !target || over.id === active.id) return from;
    const id = String(active.id);
    const targetIds = from[target].filter((x) => x !== id);
    let at = targetIds.length;
    if (!isStatus(over.id)) {
      const overIndex = from[target].indexOf(String(over.id));
      if (source === target) {
        at = overIndex;
      } else {
        const rect = active.rect.current.translated;
        const below = rect && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
        at = overIndex + (below ? 1 : 0);
      }
    } else if (source === target) {
      return from;
    }
    targetIds.splice(at, 0, id);
    return { ...from, [source]: from[source].filter((x) => x !== id), [target]: targetIds };
  };

  const describe = (id: unknown, over: unknown) => {
    const column = columnOf(over);
    const title = byId.get(String(id))?.title ?? "Task";
    return column
      ? `${title} is over ${STATUS_LABEL[column]}, position ${Math.max(1, columns[column].indexOf(String(over)) + 1)}.`
      : `${title} is not over a column.`;
  };

  // ---- The open task lives in the URL, so it can be shared and closed with Back
  const openId = useSearchParams().get("task");
  const pushed = useRef(false);
  const open = (id: string) => {
    pushed.current = true;
    window.history.pushState(null, "", `?task=${id}`);
  };
  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  const copyLink = async (task: Pick<Task, "id">) => {
    const url = `${window.location.origin}${board.board.path}?task=${task.id}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ tone: "info", message: "Link copied." });
    } catch {
      toast({ tone: "error", message: `Copying was blocked by the browser. The link is ${url}` });
    }
  };

  const [quickEditId, setQuickEditId] = useState<string | null>(null);
  const quickEdit = quickEditId ? byId.get(quickEditId) : undefined;
  const dragged = drag && byId.get(drag.id);
  const total = (s: Status) => tasks.reduce((n, t) => n + (t.status === s ? 1 : 0), 0);

  return (
    <>
      <TopBar />
      <main id="main" className="mx-auto flex min-h-[calc(100dvh-3.5rem-1px)] max-w-[1360px] flex-col px-4 pt-4 pb-28 md:h-[calc(100dvh-3.5rem-1px)] md:min-h-[36rem] md:px-8 md:pt-5 md:pb-8">
        <nav aria-label="Breadcrumb">
          <ol className="-ml-1 flex flex-wrap items-center gap-0.5 text-[0.9375rem] text-slate">
            <li>
              <Link
                href="/"
                className="inline-flex min-h-9 items-center rounded-lg px-1 hover:text-ink hover:underline hover:underline-offset-4 max-md:min-h-11"
              >
                Home
              </Link>
            </li>
            {board.board.module === "konu" && (
              <li className="flex items-center gap-0.5">
                <ChevronRight aria-hidden className="size-4" />
                <Link
                  href="/konu"
                  className="inline-flex min-h-9 items-center rounded-lg px-1 hover:text-ink hover:underline hover:underline-offset-4 max-md:min-h-11"
                >
                  KONU
                </Link>
              </li>
            )}
            <li className="flex items-center gap-0.5">
              <ChevronRight aria-hidden className="size-4" />
              <span aria-current="page" className="px-1 font-medium text-ink">
                {board.board.name}
              </span>
            </li>
          </ol>
        </nav>

        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">{board.board.name}</h1>
            <div className="mt-1">
              <BoardLinks board={board.board} onSaved={board.setBoard} />
            </div>
          </div>
          <ReportControl compact boards={[board.board]} timeZone={timeZone} />
        </div>

        <div className="mt-4 mb-4 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-primary max-md:hidden" onClick={() => compose("not_started")}>
            <Plus aria-hidden className="size-4" />
            Add task
          </button>
          <div className="relative min-w-0 flex-1 max-md:basis-full md:max-w-xs">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate" />
            <input
              type="search"
              aria-label={`Search ${board.board.name}`}
              placeholder="Search this board"
              className="field pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by assignee"
            className="field w-auto max-w-44 min-w-0 max-md:flex-1"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">Any assignee</option>
            <option value="none">Unassigned</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by priority"
            className="field w-auto min-w-0 max-md:flex-1"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            <option value="">Any priority</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
          {filtered && (
            <button
              type="button"
              className="min-h-10 rounded-control px-2 text-[0.9375rem] font-medium underline underline-offset-4 max-md:min-h-11"
              onClick={clearFilters}
            >
              Clear
            </button>
          )}
          {board.stale && (
            <p role="status" className="text-sm text-slate md:ml-auto">
              Couldn’t check for updates.{" "}
              <button type="button" className="min-h-9 font-medium text-ink underline underline-offset-4" onClick={board.refresh}>
                Try again
              </button>
            </p>
          )}
        </div>

        <div
          role="group"
          aria-label="Choose a column"
          className="sticky top-0 z-20 -mx-4 mb-2 grid grid-cols-3 gap-1 border-b border-line bg-mist px-4 py-2 md:hidden"
        >
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={phoneStatus === s}
              onClick={() => setPhoneStatus(s)}
              className={`flex min-h-12 flex-col items-center justify-center rounded-control border px-1 text-[0.8125rem] leading-tight font-medium ${
                phoneStatus === s ? "border-ink bg-white text-ink" : "border-transparent text-slate"
              }`}
            >
              <span className="flex items-center gap-1">
                <StatusIcon status={s} className="size-3.5" />
                <span className="tabular-nums">{filtered ? visible[s].length : total(s)}</span>
              </span>
              {STATUS_LABEL[s]}
            </button>
          ))}
        </div>

        <DndContext
          id={dndId}
          sensors={sensors}
          collisionDetection={collisions}
          measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
          onDragStart={({ active }) => setDrag({ id: String(active.id), columns: visible })}
          onDragOver={(event) => setDrag((d) => d && { ...d, columns: preview(event, d.columns) })}
          onDragCancel={() => setDrag(null)}
          onDragEnd={(event) => {
            const id = String(event.active.id);
            const task = byId.get(id);
            const landed = event.over && drag ? preview(event, drag.columns) : null;
            setDrag(null);
            const status = landed && columnOf(id, landed);
            if (!task || !status) return;
            if (status === task.status && landed[status].join() === visible[status].join()) return;
            void board.move(task, status, resolveBefore(tasks, id, status, landed[status]));
          }}
          accessibility={{
            screenReaderInstructions: {
              draggable: "Press space to pick up a task. Use the arrow keys to move it, space to drop it, or escape to cancel.",
            },
            announcements: {
              onDragStart: ({ active }) => `Picked up ${byId.get(String(active.id))?.title}.`,
              onDragOver: ({ active, over }) => describe(active.id, over?.id),
              onDragEnd: ({ active, over }) => `Dropped. ${describe(active.id, over?.id)}`,
              onDragCancel: ({ active }) => `Cancelled. ${byId.get(String(active.id))?.title} is back where it was.`,
            },
          }}
        >
          <div className="grid flex-1 items-stretch gap-3 md:min-h-0 md:grid-cols-3 md:grid-rows-[minmax(0,1fr)] lg:gap-4">
            {STATUSES.map((s) => (
              <Column
                key={s}
                status={s}
                tasks={columns[s].flatMap((id) => byId.get(id) ?? [])}
                total={total(s)}
                filtered={filtered}
                shownOnPhone={phoneStatus === s}
                isTarget={Boolean(drag && columns[s].includes(drag.id))}
                composing={composer?.status === s}
                composeRequest={composer?.request ?? 0}
                failed={board.failedCreates.filter((f) => f.status === s)}
                onCompose={(isOpen) => (isOpen ? compose(s) : setComposer(null))}
                onCreate={(title) => void board.create(crypto.randomUUID(), title, s, me?.id ?? null)}
                onRetry={(f) => void board.create(f.id, f.title, f.status, me?.id ?? null)}
                onDiscard={board.dismissFailed}
                onClearFilters={clearFilters}
              >
                {columns[s].map((id) => {
                  const task = byId.get(id);
                  if (!task) return null;
                  const at = visible[s].indexOf(id);
                  return (
                    <SortableCard
                      key={id}
                      task={task}
                      assignee={task.assignee_id ? (names.get(task.assignee_id) ?? null) : null}
                      today={today}
                      onOpen={() => open(id)}
                      menu={{
                        onMove: (status) => void board.move(task, status, null),
                        onStep: (direction) => {
                          const before = stepBefore(tasks, id, visible[s], direction);
                          if (before !== undefined) void board.move(task, s, before);
                        },
                        canStep: { up: at > 0, down: at >= 0 && at < visible[s].length - 1 },
                        onQuickEdit: () => setQuickEditId(id),
                        onCopyLink: () => void copyLink(task),
                        onArchive: () => void board.archive(task),
                      }}
                    />
                  );
                })}
              </Column>
            ))}
          </div>
          <DragOverlay dropAnimation={still ? null : { ...defaultDropAnimation, duration: 180 }}>
            {dragged && <DragPreview task={dragged} assignee={dragged.assignee_id ? (names.get(dragged.assignee_id) ?? null) : null} today={today} />}
          </DragOverlay>
        </DndContext>
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:hidden">
        <button type="button" className="btn btn-primary w-full" onClick={() => compose(phoneStatus)}>
          <Plus aria-hidden className="size-4" />
          Add task
        </button>
      </div>

      {openId && <TaskDrawer key={openId} id={openId} board={board} onClose={close} onCopyLink={() => void copyLink({ id: openId })} />}
      {quickEdit && <QuickEdit task={quickEdit} onSave={(patch) => board.save(quickEdit.id, patch)} onClose={() => setQuickEditId(null)} />}
    </>
  );
}
