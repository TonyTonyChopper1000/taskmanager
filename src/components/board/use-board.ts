"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { getJson, messageOf, send } from "@/lib/api";
import { editTask, newTask, placeTask } from "@/lib/board-ops";
import { useBoardSignals } from "@/lib/realtime";
import { STATUS_LABEL, type BoardData, type Status, type Task, type TaskPatch } from "@/lib/types";
import { useToast } from "../toasts";

type Op = { id: number; apply: (tasks: Task[]) => Task[]; run: () => Promise<unknown> };
export type FailedCreate = { id: string; title: string; status: Status; message: string };

/**
 * Shows the server's tasks with unsaved changes applied on top. A failed change
 * is simply dropped from that stack, which restores the previous state without
 * disturbing anything saved or changed since. Saves run one at a time, in order.
 */
export function useBoard(initial: BoardData) {
  const [data, setData] = useState(initial);
  const [ops, setOps] = useState<Op[]>([]);
  const [failedCreates, setFailedCreates] = useState<FailedCreate[]>([]);
  const [stale, setStale] = useState(false);
  const toast = useToast();

  const boardId = initial.board.id;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const writes = useRef(0);
  const reads = useRef(0);
  const nextOp = useRef(1);

  const refresh = useCallback(async () => {
    // A change is being saved; the queue refreshes when it empties.
    if (pending.current > 0) return;
    const turn = ++reads.current;
    const writesBefore = writes.current;
    try {
      const next = await getJson<BoardData>(`/api/boards/${boardId}`);
      if (turn !== reads.current || writesBefore !== writes.current) return;
      setData(next);
      setStale(false);
    } catch {
      if (turn === reads.current) setStale(true);
    }
  }, [boardId]);

  useBoardSignals(refresh, boardId);

  /** Applies a change now and saves it in turn. Rejects if saving fails. */
  const commit = useCallback(
    (apply: Op["apply"], run: Op["run"]): Promise<void> => {
      const op: Op = { id: nextOp.current++, apply, run };
      pending.current++;
      writes.current++;
      setOps((all) => [...all, op]);
      const result = queue.current.then(run).then(() => setData((d) => ({ ...d, tasks: op.apply(d.tasks) })));
      const settled = result.finally(() => {
        setOps((all) => all.filter((o) => o.id !== op.id));
        if (--pending.current === 0) void refresh();
      });
      queue.current = settled.catch(() => {});
      return settled;
    },
    [refresh],
  );

  /** Like `commit`, but reports a failure in a toast with a retry. */
  const attempt = useCallback(
    (failure: string, apply: Op["apply"], run: Op["run"]): Promise<boolean> =>
      commit(apply, run).then(
        () => true,
        (error) => {
          toast({
            tone: "error",
            message: `${failure} ${messageOf(error)}`,
            action: { label: "Retry", run: () => void attempt(failure, apply, run) },
          });
          return false;
        },
      ),
    [commit, toast],
  );

  const tasks = useMemo(() => ops.reduce((all, op) => op.apply(all), data.tasks), [ops, data.tasks]);

  const actions = useMemo(() => {
    const create = async (id: string, title: string, status: Status, creatorId: string | null) => {
      setFailedCreates((all) => all.filter((f) => f.id !== id));
      try {
        await commit(
          (all) => (all.some((t) => t.id === id) ? all : [newTask(id, boardId, title, status), ...all]),
          () => send("POST", "/api/tasks", { id, boardId, title, status, creatorId }),
        );
      } catch (error) {
        setFailedCreates((all) => [...all, { id, title, status, message: messageOf(error) }]);
      }
    };
    const move = (task: Pick<Task, "id" | "title">, status: Status, beforeId: string | null) =>
      attempt(
        `“${short(task.title)}” wasn’t moved to ${STATUS_LABEL[status]}, so it’s back where it was.`,
        (all) => placeTask(all, task.id, status, beforeId),
        () => send("POST", `/api/tasks/${task.id}/move`, { status, beforeId }),
      );
    /** Rejects on failure, for forms that keep the person's input themselves. */
    const save = (id: string, patch: TaskPatch) =>
      commit(
        (all) => editTask(all, id, patch),
        () => send("PATCH", `/api/tasks/${id}`, patch),
      );
    const edit = (task: Pick<Task, "id" | "title">, patch: TaskPatch) =>
      attempt(
        `The change to “${short(task.title)}” wasn’t saved.`,
        (all) => editTask(all, task.id, patch),
        () => send("PATCH", `/api/tasks/${task.id}`, patch),
      );
    const restore = (task: Pick<Task, "id" | "title">) =>
      attempt(
        `“${short(task.title)}” wasn’t restored.`,
        (all) => all,
        () => send("POST", `/api/tasks/${task.id}/archive`, { archived: false }),
      );
    const archive = async (task: Pick<Task, "id" | "title">) => {
      const ok = await attempt(
        `“${short(task.title)}” wasn’t archived.`,
        (all) => all.filter((t) => t.id !== task.id),
        () => send("POST", `/api/tasks/${task.id}/archive`, { archived: true }),
      );
      if (ok) toast({ tone: "info", message: `Archived “${short(task.title)}”.`, action: { label: "Undo", run: () => void restore(task) } });
      return ok;
    };
    return { create, move, save, edit, archive, restore };
  }, [attempt, boardId, commit, toast]);

  return {
    ...data,
    tasks,
    stale,
    failedCreates,
    dismissFailed: (id: string) => setFailedCreates((all) => all.filter((f) => f.id !== id)),
    setBoard: (board: BoardData["board"]) => setData((d) => ({ ...d, board })),
    addPerson: (person: BoardData["people"][number]) =>
      setData((d) =>
        d.people.some((p) => p.id === person.id) ? d : { ...d, people: [...d.people, person].sort((a, b) => a.name.localeCompare(b.name)) },
      ),
    refresh,
    ...actions,
  };
}

export type BoardState = ReturnType<typeof useBoard>;

export const short = (title: string) => (title.length > 48 ? `${title.slice(0, 47).trimEnd()}…` : title);
