export const STATUSES = ["not_started", "in_progress", "completed"] as const;
export const PRIORITIES = ["urgent", "high", "medium", "low"] as const;
export const WORK_TYPES = ["feature", "improvement", "bug_fix", "other"] as const;

export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type WorkType = (typeof WORK_TYPES)[number];
export type ModuleSlug = "konu" | "draperu" | "landplan";

export const STATUS_LABEL: Record<Status, string> = {
  not_started: "Not Yet Started",
  in_progress: "In Progress",
  completed: "Completed",
};
export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};
export const WORK_TYPE_LABEL: Record<WorkType, string> = {
  feature: "Feature",
  improvement: "Improvement",
  bug_fix: "Bug fix",
  other: "Other",
};

/** The six KONU routes. The database enforces the same list. */
export const KONU_BOARD_NAMES: Record<string, string> = {
  pulse: "Konu Pulse",
  gis: "Konu GIS",
  v2: "KONU V2",
  ai: "Konu AI",
  voice: "Konu Voice",
  hub: "Konu HUB",
};

export type Person = { id: string; name: string };

export type Board = {
  id: string;
  module: ModuleSlug;
  slug: string;
  name: string;
  path: string;
  sourceUrl: string | null;
  repositoryUrl: string | null;
};

export type BoardSummary = Board & { open: number; completed: number; total: number };

export type HomeData = { timeZone: string; boards: BoardSummary[]; people: Person[] };

export type Task = {
  id: string;
  board_id: string;
  title: string;
  description: string;
  status: Status;
  priority: Priority;
  work_type: WorkType;
  outcome: string | null;
  assignee_id: string | null;
  due_date: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  checklist_done: number;
  checklist_total: number;
};

export type BoardData = { timeZone: string; board: Board; people: Person[]; tasks: Task[] };

export type ChecklistItem = { id: string; body: string; done: boolean; position: number };
export type Comment = { id: string; body: string; author: string; created_at: string };
export type TaskDetail = { task: Task; creator: string | null; checklist: ChecklistItem[]; comments: Comment[] };

export type TaskPatch = Partial<Pick<Task, "title" | "description" | "priority" | "work_type" | "outcome" | "assignee_id" | "due_date">>;

export type SearchHit = { id: string; title: string; status: Status; boardName: string; boardPath: string; trail: string };
