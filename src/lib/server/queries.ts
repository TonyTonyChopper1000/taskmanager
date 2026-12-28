import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import type { Board, BoardData, HomeData, ModuleSlug, Person, SearchHit, Status, Task, TaskDetail, TaskPatch } from "@/lib/types";
import { db } from "./db";

/** An error whose message is safe and useful to show. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

function unwrap<T>({ data, error }: { data: T; error: PostgrestError | null }): NonNullable<T> {
  if (error) {
    if (error.code === "P0002") throw new UserError(`${error.message}.`, 404);
    if (error.code === "22023") throw new UserError(error.message);
    if (error.code === "23503") throw new UserError("Something this refers to no longer exists.");
    if (error.code === "23514") throw new UserError("That value isn’t allowed.");
    throw new Error(`Database: ${error.code} ${error.message}`);
  }
  return data as NonNullable<T>;
}

type BoardRow = {
  id: string;
  module_slug: ModuleSlug;
  slug: string;
  name: string;
  position: number;
  source_url: string | null;
  repository_url: string | null;
};
const BOARD_COLUMNS = "id, module_slug, slug, name, position, source_url, repository_url";
const MODULE_ORDER: ModuleSlug[] = ["konu", "draperu", "landplan"];

function toBoard(row: BoardRow): Board {
  return {
    id: row.id,
    module: row.module_slug,
    slug: row.slug,
    name: row.name,
    path: row.module_slug === "konu" ? `/konu/${row.slug}` : `/${row.slug}`,
    sourceUrl: row.source_url,
    repositoryUrl: row.repository_url,
  };
}

export async function getWorkspace(): Promise<{ id: string; time_zone: string }> {
  return unwrap(await db().from("workspaces").select("id, time_zone").order("created_at").limit(1).single());
}

export async function getBoards(): Promise<Board[]> {
  const rows = unwrap(await db().from("boards").select(BOARD_COLUMNS).returns<BoardRow[]>());
  return rows.sort((a, b) => MODULE_ORDER.indexOf(a.module_slug) - MODULE_ORDER.indexOf(b.module_slug) || a.position - b.position).map(toBoard);
}

export async function getPeople(): Promise<Person[]> {
  return unwrap(await db().from("people").select("id, name").order("name").returns<Person[]>());
}

export async function getHome(): Promise<HomeData> {
  const [workspace, boards, people, counts] = await Promise.all([
    getWorkspace(),
    getBoards(),
    getPeople(),
    db()
      .rpc("board_counts")
      .then((r) => unwrap(r) as { board_id: string; open_count: number; completed_count: number; total_count: number }[]),
  ]);
  const byId = new Map(counts.map((c) => [c.board_id, c]));
  return {
    timeZone: workspace.time_zone,
    people,
    boards: boards.map((b) => {
      const c = byId.get(b.id);
      return { ...b, open: c?.open_count ?? 0, completed: c?.completed_count ?? 0, total: c?.total_count ?? 0 };
    }),
  };
}

export async function getBoard(module: string, slug: string): Promise<BoardData | null> {
  const row = unwrapMaybe(await db().from("boards").select(BOARD_COLUMNS).eq("module_slug", module).eq("slug", slug).maybeSingle<BoardRow>());
  return row && boardData(toBoard(row));
}

export async function getBoardById(id: string): Promise<BoardData | null> {
  const row = unwrapMaybe(await db().from("boards").select(BOARD_COLUMNS).eq("id", id).maybeSingle<BoardRow>());
  return row && boardData(toBoard(row));
}

function unwrapMaybe<T>(result: { data: T | null; error: PostgrestError | null }): T | null {
  if (result.error) unwrap(result);
  return result.data;
}

async function boardData(board: Board): Promise<BoardData> {
  const [workspace, people, tasks] = await Promise.all([
    getWorkspace(),
    getPeople(),
    db()
      .rpc("board_tasks", { p_board: board.id })
      .then((r) => unwrap(r) as Task[]),
  ]);
  return { timeZone: workspace.time_zone, board, people, tasks };
}

export async function setBoardLinks(id: string, links: { source_url: string | null; repository_url: string | null }): Promise<Board> {
  const row = unwrapMaybe(await db().from("boards").update(links).eq("id", id).select(BOARD_COLUMNS).maybeSingle<BoardRow>());
  if (!row) throw new UserError("Board not found.", 404);
  return toBoard(row);
}

export async function getTask(id: string): Promise<TaskDetail | null> {
  const row = unwrapMaybe(
    await db()
      .from("tasks")
      .select(
        "id, board_id, title, description, status, priority, work_type, outcome, assignee_id, due_date, archived_at, created_at, updated_at, creator_id",
      )
      .eq("id", id)
      .maybeSingle<Omit<Task, "checklist_done" | "checklist_total"> & { creator_id: string | null }>(),
  );
  if (!row) return null;
  const [people, checklist, comments] = await Promise.all([
    getPeople(),
    db()
      .from("checklist_items")
      .select("id, body, done, position")
      .eq("task_id", id)
      .order("position")
      .order("id")
      .returns<TaskDetail["checklist"]>()
      .then(unwrap),
    db()
      .from("comments")
      .select("id, body, author_id, created_at")
      .eq("task_id", id)
      .order("created_at")
      .order("id")
      .returns<{ id: string; body: string; author_id: string; created_at: string }[]>()
      .then(unwrap),
  ]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const { creator_id, ...task } = row;
  return {
    task: { ...task, checklist_done: checklist.filter((i) => i.done).length, checklist_total: checklist.length },
    creator: creator_id ? (names.get(creator_id) ?? null) : null,
    checklist,
    comments: comments.map((c) => ({ id: c.id, body: c.body, created_at: c.created_at, author: names.get(c.author_id) ?? "Unknown" })),
  };
}

export async function createTask(input: { id: string; boardId: string; title: string; status: Status; creatorId: string | null }) {
  const { error } = await db().rpc("create_task", {
    p_id: input.id,
    p_board: input.boardId,
    p_title: input.title,
    p_status: input.status,
    p_creator: input.creatorId,
  });
  if (error) unwrap({ data: null, error });
}

export async function patchTask(id: string, patch: TaskPatch) {
  const row = unwrapMaybe(await db().from("tasks").update(patch).eq("id", id).select("id").maybeSingle());
  if (!row) throw new UserError("Task not found.", 404);
}

export async function moveTask(id: string, status: Status, beforeId: string | null) {
  const { error } = await db().rpc("move_task", { p_task: id, p_status: status, p_before: beforeId });
  if (error) unwrap({ data: null, error });
}

export async function setArchived(id: string, archived: boolean) {
  const { error } = await db().rpc("set_task_archived", { p_task: id, p_archived: archived });
  if (error) unwrap({ data: null, error });
}

export async function addChecklistItem(input: { id: string; taskId: string; body: string; position: number }) {
  const { error } = await db()
    .from("checklist_items")
    .upsert({ id: input.id, task_id: input.taskId, body: input.body, position: input.position }, { onConflict: "id", ignoreDuplicates: true });
  if (error) unwrap({ data: null, error });
}

export async function patchChecklistItem(taskId: string, id: string, patch: { body?: string; done?: boolean }) {
  const row = unwrapMaybe(await db().from("checklist_items").update(patch).eq("task_id", taskId).eq("id", id).select("id").maybeSingle());
  if (!row) throw new UserError("That checklist item no longer exists.", 404);
}

export async function deleteChecklistItem(taskId: string, id: string) {
  const { error } = await db().from("checklist_items").delete().eq("task_id", taskId).eq("id", id);
  if (error) unwrap({ data: null, error });
}

export async function addComment(input: { id: string; taskId: string; authorId: string; body: string }) {
  const workspace = await getWorkspace();
  const { error } = await db()
    .from("comments")
    .upsert(
      { id: input.id, workspace_id: workspace.id, task_id: input.taskId, author_id: input.authorId, body: input.body },
      { onConflict: "id", ignoreDuplicates: true },
    );
  if (error) unwrap({ data: null, error });
}

/** Adds a name, or returns the existing person when the name is already in use. */
export async function ensurePerson(name: string): Promise<Person> {
  const workspace = await getWorkspace();
  const { data, error } = await db().from("people").insert({ workspace_id: workspace.id, name }).select("id, name").single<Person>();
  if (!error) return data;
  if (error.code === "23505") {
    const match = (await getPeople()).find((p) => p.name.trim().toLowerCase() === name.toLowerCase());
    if (match) return match;
  }
  return unwrap({ data, error });
}

export async function searchTasks(query: string): Promise<SearchHit[]> {
  const [boards, rows] = await Promise.all([
    getBoards(),
    db()
      .rpc("search_tasks", { p_query: query })
      .then((r) => unwrap(r) as { id: string; title: string; status: Status; board_id: string }[]),
  ]);
  const byId = new Map(boards.map((b) => [b.id, b]));
  return rows.flatMap((r) => {
    const board = byId.get(r.board_id);
    if (!board) return [];
    return {
      id: r.id,
      title: r.title,
      status: r.status,
      boardName: board.name,
      boardPath: board.path,
      trail: board.module === "konu" ? `KONU › ${board.name}` : board.name,
    };
  });
}

export type ReportData = {
  time_zone: string;
  today: string;
  generated_at: string;
  history_started_at: string;
  history_start_date: string;
  history_missing: boolean;
  history_partial: boolean;
  boards: { id: string; name: string; module: ModuleSlug; slug: string; source_url: string | null; repository_url: string | null }[];
  completed: {
    task_id: string;
    board_id: string;
    title: string;
    work_type: "feature" | "improvement" | "bug_fix" | "other";
    priority: "urgent" | "high" | "medium" | "low";
    outcome: string | null;
    completed_at: string;
    local_date: string;
  }[];
  reopened: { task_id: string; board_id: string; title: string; status: Status; local_date: string }[];
  added: number;
  started: { task_id: string; board_id: string; title: string; local_date: string }[];
  upcoming: {
    task_id: string;
    board_id: string;
    title: string;
    status: "not_started" | "in_progress";
    priority: "urgent" | "high" | "medium" | "low";
    outcome: string | null;
    description: string;
    assignee: string | null;
    due_date: string | null;
  }[];
  undated: { task_id: string; board_id: string; title: string }[];
};

export async function getReportData(boardIds: string[], from: string, to: string): Promise<ReportData> {
  return unwrap(await db().rpc("report_data", { p_boards: boardIds, p_from: from, p_to: to })) as ReportData;
}
