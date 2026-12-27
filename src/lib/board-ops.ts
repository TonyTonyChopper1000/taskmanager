import type { Status, Task, TaskPatch } from "./types";

/** `tasks` is kept in board order; each column is a filter of it. */
export function placeTask(tasks: Task[], id: string, status: Status, beforeId: string | null): Task[] {
  const task = tasks.find((t) => t.id === id);
  if (!task) return tasks;
  const rest = tasks.filter((t) => t.id !== id);
  const at = beforeId ? rest.findIndex((t) => t.id === beforeId && t.status === status) : -1;
  const moved = { ...task, status };
  return at < 0 ? [...rest, moved] : [...rest.slice(0, at), moved, ...rest.slice(at)];
}

export function editTask(tasks: Task[], id: string, patch: TaskPatch): Task[] {
  return tasks.map((t) => (t.id === id ? { ...t, ...patch } : t));
}

export function newTask(id: string, boardId: string, title: string, status: Status): Task {
  const now = new Date().toISOString();
  return {
    id,
    board_id: boardId,
    title,
    description: "",
    status,
    priority: "medium",
    work_type: "other",
    outcome: null,
    assignee_id: null,
    due_date: null,
    archived_at: null,
    created_at: now,
    updated_at: now,
    checklist_done: 0,
    checklist_total: 0,
  };
}

/**
 * Turns a drop among the visible cards into a position in the full column, so
 * dropping while a filter is on never disturbs the hidden cards.
 */
export function resolveBefore(tasks: Task[], id: string, status: Status, visibleOrder: string[]): string | null {
  const at = visibleOrder.indexOf(id);
  const next = visibleOrder[at + 1];
  if (next) return next;
  const previous = visibleOrder[at - 1];
  if (!previous) return null;
  const column = tasks.filter((t) => t.status === status && t.id !== id);
  return column[column.findIndex((t) => t.id === previous) + 1]?.id ?? null;
}

/** The `beforeId` that moves a card one place up or down among the visible cards, or undefined at an edge. */
export function stepBefore(tasks: Task[], id: string, visible: string[], direction: -1 | 1): string | null | undefined {
  const at = visible.indexOf(id);
  const target = at + direction;
  if (at < 0 || target < 0 || target >= visible.length) return undefined;
  const order = visible.filter((x) => x !== id);
  order.splice(target, 0, id);
  const task = tasks.find((t) => t.id === id)!;
  return resolveBefore(tasks, id, task.status, order);
}
