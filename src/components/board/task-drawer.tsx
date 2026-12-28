"use client";

import { Archive, ArchiveRestore, Link2, Trash2, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getJson, messageOf, send } from "@/lib/api";
import { formatTimestamp } from "@/lib/dates";
import {
  PRIORITIES,
  PRIORITY_LABEL,
  STATUS_LABEL,
  STATUSES,
  WORK_TYPE_LABEL,
  WORK_TYPES,
  type ChecklistItem,
  type Priority,
  type Status,
  type TaskDetail,
  type TaskPatch,
  type WorkType,
} from "@/lib/types";
import { saveMe, useMe } from "../identity";
import { StatusIcon } from "../status";
import { useToast } from "../toasts";
import { OUTCOME_HINT, SnapshotNote } from "./quick-edit";
import type { BoardState } from "./use-board";

type Props = { id: string; board: BoardState; onClose: () => void; onCopyLink: () => void };
type Draft = { title?: string; description?: string; outcome?: string };

export function TaskDrawer({ id, board, onClose, onCopyLink }: Props) {
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [problem, setProblem] = useState<{ message: string; missing: boolean } | null>(null);
  const card = board.tasks.find((t) => t.id === id);
  // Reload when this task changes anywhere, including in someone else's window.
  const version = card ? `${card.updated_at}|${card.checklist_done}/${card.checklist_total}` : "";
  const turn = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const next = await getJson<TaskDetail>(`/api/tasks/${id}`);
      if (mine !== turn.current) return;
      setDetail(next);
      setProblem(null);
    } catch (error) {
      if (mine === turn.current) setProblem({ message: messageOf(error), missing: error instanceof ApiError && error.status === 404 });
    }
  }, [id]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state changes only after the request finishes
  useEffect(() => void load(), [load, version, board.tasks.length]);

  const wrongBoard = detail && detail.task.board_id !== board.board.id;
  const closeRef = useRef<() => void>(onClose);

  return (
    <Dialog.Root open onOpenChange={(open) => !open && closeRef.current()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-ink/35" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            // Focus the panel, not the title field, so phones don't open a keyboard.
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            document.querySelector<HTMLElement>(`[data-task="${id}"]`)?.focus();
          }}
          onInteractOutside={(e) => {
            if ((e.target as HTMLElement).closest("[data-toasts]")) e.preventDefault();
          }}
          className="fixed inset-y-0 right-0 z-40 flex h-dvh w-full animate-sheet-in flex-col bg-white shadow-lift outline-none md:max-w-[560px] md:rounded-l-card"
        >
          {!detail || wrongBoard || problem?.missing ? (
            <>
              <div className="flex justify-end p-3">
                <Dialog.Close className="btn-icon" aria-label="Close">
                  <X aria-hidden className="size-5" />
                </Dialog.Close>
              </div>
              <div className="px-6">
                <Dialog.Title className="text-xl font-semibold">
                  {problem?.missing || wrongBoard ? "This task isn’t on this board" : problem ? "This task couldn’t load" : "Loading task…"}
                </Dialog.Title>
                {(problem || wrongBoard) && (
                  <p className="mt-2 text-slate">
                    {problem?.missing || wrongBoard
                      ? "The link may be incomplete, or it points to another board. Search from Home to find it."
                      : problem?.message}
                  </p>
                )}
                {problem && !problem.missing && (
                  <button type="button" className="btn btn-primary mt-4" onClick={load}>
                    Try again
                  </button>
                )}
              </div>
            </>
          ) : (
            <TaskForm
              detail={detail}
              setDetail={setDetail}
              reload={load}
              board={board}
              onClose={onClose}
              closeRef={closeRef}
              onCopyLink={onCopyLink}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

type FormProps = {
  detail: TaskDetail;
  setDetail: React.Dispatch<React.SetStateAction<TaskDetail | null>>;
  reload: () => Promise<void>;
  board: BoardState;
  onClose: () => void;
  closeRef: React.RefObject<() => void>;
  onCopyLink: () => void;
};

function TaskForm({ detail, setDetail, reload, board, onClose, closeRef, onCopyLink }: FormProps) {
  const id = detail.task.id;
  const task = { ...detail.task, ...board.tasks.find((t) => t.id === id) };
  const archived = task.archived_at !== null && !board.tasks.some((t) => t.id === id);

  // ---- Text fields save when you leave them. Until a save succeeds, the draft stays.
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef(draft);
  const update = (patch: Draft) => {
    draftRef.current = { ...draftRef.current, ...patch };
    setDraft(draftRef.current);
  };
  const value = (key: keyof Draft) => draft[key] ?? task[key] ?? "";

  const unsaved = (): TaskPatch => {
    const d = draftRef.current;
    const patch: TaskPatch = {};
    if (d.title !== undefined && d.title.trim() !== task.title) patch.title = d.title.trim();
    if (d.description !== undefined && d.description !== task.description) patch.description = d.description;
    if (d.outcome !== undefined && (d.outcome.trim() || null) !== task.outcome) patch.outcome = d.outcome.trim() || null;
    return patch;
  };

  /** Saves any draft text. Resolves to false, keeping the draft, when it can't. */
  const flush = async (): Promise<boolean> => {
    const patch = unsaved();
    if (Object.keys(patch).length === 0) {
      if (draftRef.current.title === undefined || draftRef.current.title.trim()) {
        draftRef.current = {};
        setDraft({});
      }
      setError(null);
      return true;
    }
    if (patch.title === "") {
      setError("A task needs a title.");
      return false;
    }
    const sent = draftRef.current;
    setSaving(true);
    try {
      await board.save(id, patch);
      setDetail((d) => d && { ...d, task: { ...d.task, ...patch } });
      // Keep anything typed while the save was running.
      const rest = Object.fromEntries(Object.entries(draftRef.current).filter(([k, v]) => sent[k as keyof Draft] !== v)) as Draft;
      draftRef.current = rest;
      setDraft(rest);
      setError(null);
      return true;
    } catch (err) {
      setError(`${messageOf(err)} Your changes aren’t saved yet.`);
      return false;
    } finally {
      setSaving(false);
    }
  };
  const requestClose = async () => {
    if (await flush()) onClose();
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
    closeRef.current = () => void requestClose();
  });
  // Browser Back closes the drawer without asking, so save on the way out.
  useEffect(() => () => void flushRef.current(), []);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (Object.keys(draftRef.current).length > 0) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const edit = async (patch: TaskPatch) => {
    if (await board.edit(task, patch)) setDetail((d) => d && { ...d, task: { ...d.task, ...patch } });
  };

  return (
    <>
      <div className="flex items-center gap-1 border-b border-line py-2 pr-3 pl-6">
        <p role="status" className="mr-auto text-sm text-slate">
          {saving ? "Saving…" : Object.keys(draft).length > 0 ? "Saves when you leave the field" : "All changes saved"}
        </p>
        <button type="button" className="btn-icon" aria-label="Copy task link" title="Copy task link" onClick={onCopyLink}>
          <Link2 aria-hidden className="size-[18px]" />
        </button>
        {!archived && (
          <button
            type="button"
            className="btn-icon"
            aria-label="Archive task"
            title="Archive task"
            onClick={async () => {
              if ((await flush()) && (await board.archive(task))) onClose();
            }}
          >
            <Archive aria-hidden className="size-[18px]" />
          </button>
        )}
        <Dialog.Close className="btn-icon" aria-label="Close task">
          <X aria-hidden className="size-5" />
        </Dialog.Close>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-5 pb-8" data-drawer-scroll>
        {archived && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-panel bg-column-todo px-4 py-3">
            <p>This task is archived.</p>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={async () => {
                if (await board.restore(task)) await reload();
              }}
            >
              <ArchiveRestore aria-hidden className="size-4" />
              Restore
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="mb-4 rounded-panel bg-rose-soft px-4 py-3 text-rose">
            <p>{error}</p>
            <div className="mt-1 flex gap-4">
              <button type="button" className="min-h-9 font-medium underline underline-offset-4" onClick={() => void flush()}>
                Retry
              </button>
              <button
                type="button"
                className="min-h-9 font-medium underline underline-offset-4"
                onClick={() => {
                  draftRef.current = {};
                  setDraft({});
                  setError(null);
                }}
              >
                Discard my changes
              </button>
            </div>
          </div>
        )}

        <Dialog.Title className="sr-only">{task.title}</Dialog.Title>
        <label className="label" htmlFor="task-title">
          Title
        </label>
        <textarea
          id="task-title"
          rows={1}
          maxLength={300}
          className="field field-sizing-content resize-none text-lg font-semibold max-md:text-lg"
          aria-invalid={draft.title !== undefined && !draft.title.trim()}
          value={value("title")}
          onBlur={() => void flush()}
          onChange={(e) => update({ title: e.target.value.replace(/\n/g, " ") })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
        />

        <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
          <div className="max-sm:col-span-2">
            <label className="label" htmlFor="task-status">
              Status
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2">
                <StatusIcon status={task.status} />
              </span>
              <select
                id="task-status"
                className="field pl-9"
                disabled={archived}
                value={task.status}
                onChange={async (e) => {
                  const status = e.target.value as Status;
                  // Save text first: completing records the title and outcome for reports.
                  if (await flush()) void board.move(task, status, null);
                }}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="task-priority">
              Priority
            </label>
            <select id="task-priority" className="field" value={task.priority} onChange={(e) => void edit({ priority: e.target.value as Priority })}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_LABEL[p]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="task-due">
              Due date
            </label>
            <DueDate value={task.due_date} onSave={(due_date) => void edit({ due_date })} />
          </div>
          <Assignee board={board} value={task.assignee_id} onChange={(assignee_id) => void edit({ assignee_id })} />
        </div>

        <fieldset className="mt-6 rounded-panel border border-line bg-mist p-4">
          <legend className="float-left mb-3 w-full font-semibold">For the progress report</legend>
          <div className="clear-both">
            <label className="label" htmlFor="task-type">
              Work type
            </label>
            <select id="task-type" className="field" value={task.work_type} onChange={(e) => void edit({ work_type: e.target.value as WorkType })}>
              {WORK_TYPES.map((t) => (
                <option key={t} value={t}>
                  {WORK_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-4">
            <label className="label" htmlFor="task-outcome">
              What changed?
            </label>
            <textarea
              id="task-outcome"
              rows={2}
              maxLength={1000}
              className="field field-sizing-content min-h-16"
              aria-describedby="outcome-hint"
              value={value("outcome")}
              onChange={(e) => update({ outcome: e.target.value })}
              onBlur={() => void flush()}
            />
            <p id="outcome-hint" className="mt-1.5 text-sm text-slate">
              {OUTCOME_HINT}
            </p>
            {task.status === "completed" && <SnapshotNote />}
          </div>
        </fieldset>

        <div className="mt-6">
          <label className="label" htmlFor="task-description">
            Description
          </label>
          <textarea
            id="task-description"
            rows={3}
            maxLength={10000}
            className="field field-sizing-content min-h-24"
            aria-describedby="description-hint"
            value={value("description")}
            onChange={(e) => update({ description: e.target.value })}
            onBlur={() => void flush()}
          />
          <p id="description-hint" className="mt-1.5 text-sm text-slate">
            While the task is open, reports show the first sentence unless “What changed?” is filled in.
          </p>
        </div>

        <Checklist taskId={id} items={detail.checklist} setDetail={setDetail} reload={reload} onChanged={board.refresh} />
        <Comments detail={detail} reload={reload} timeZone={board.timeZone} addPerson={board.addPerson} />

        <p className="mt-8 border-t border-line pt-4 text-sm text-slate">
          Added {formatTimestamp(task.created_at, board.timeZone)}
          {detail.creator && ` by ${detail.creator}`}
        </p>
      </div>
    </>
  );
}

/** Commits on blur or a picker choice, so typing a year digit by digit doesn't save each step. */
function DueDate({ value, onSave }: { value: string | null; onSave: (value: string | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && (draft || null) !== value && (draft === "" || draft >= "2000-01-01")) onSave(draft || null);
    setDraft(null);
  };
  return (
    <input
      id="task-due"
      type="date"
      min="2000-01-01"
      max="2100-12-31"
      className="field"
      value={draft ?? value ?? ""}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
    />
  );
}

function Assignee({ board, value, onChange }: { board: BoardState; value: string | null; onChange: (id: string | null) => void }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const add = async () => {
    if (!name.trim()) return setAdding(false);
    try {
      const person = await send<{ id: string; name: string }>("POST", "/api/people", { name: name.trim() });
      board.addPerson(person);
      onChange(person.id);
      setAdding(false);
      setName("");
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  };
  return (
    <div className="min-w-0 max-sm:col-span-2">
      <label className="label" htmlFor="task-assignee">
        Assignee
      </label>
      {adding ? (
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            id="task-assignee"
            autoFocus
            className="field min-w-0"
            placeholder="New name"
            maxLength={80}
            value={name}
            aria-invalid={Boolean(error)}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setAdding(false);
              }
            }}
          />
          <button type="submit" className="btn btn-primary px-3">
            Add
          </button>
        </form>
      ) : (
        <select
          id="task-assignee"
          className="field"
          value={value ?? ""}
          onChange={(e) => (e.target.value === "add" ? setAdding(true) : onChange(e.target.value || null))}
        >
          <option value="">Unassigned</option>
          {board.people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          <option value="add">Add a name…</option>
        </select>
      )}
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-rose">
          {error}
        </p>
      )}
    </div>
  );
}

type ChecklistProps = {
  taskId: string;
  items: ChecklistItem[];
  setDetail: FormProps["setDetail"];
  reload: () => Promise<void>;
  onChanged: () => void;
};

function Checklist({ taskId, items, setDetail, reload, onChanged }: ChecklistProps) {
  const toast = useToast();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const newId = useRef(crypto.randomUUID());
  const busy = useRef(false);
  const done = items.filter((i) => i.done).length;

  const change = async (failure: string, apply: (items: ChecklistItem[]) => ChecklistItem[], run: () => Promise<unknown>) => {
    setDetail((d) => d && { ...d, checklist: apply(d.checklist) });
    try {
      await run();
      onChanged();
    } catch (err) {
      await reload();
      toast({ tone: "error", message: `${failure} ${messageOf(err)}`, action: { label: "Retry", run: () => void change(failure, apply, run) } });
    }
  };

  const add = async () => {
    if (!body.trim() || busy.current) return;
    busy.current = true;
    try {
      const position = Math.max(0, ...items.map((i) => i.position)) + 1;
      await send("POST", `/api/tasks/${taskId}/checklist`, { id: newId.current, body: body.trim(), position });
      newId.current = crypto.randomUUID();
      setBody("");
      setError(null);
      await reload();
      onChanged();
    } catch (err) {
      setError(`${messageOf(err)} The item wasn’t added.`);
    } finally {
      busy.current = false;
    }
  };

  return (
    <section className="mt-6" aria-labelledby="checklist-heading">
      <h3 id="checklist-heading" className="text-sm font-medium">
        Checklist
        {items.length > 0 && (
          <span className="ml-2 font-normal text-slate tabular-nums">
            {done} of {items.length} done
          </span>
        )}
      </h3>
      <ul className="mt-1">
        {items.map((item) => (
          <li key={item.id} className="flex items-start gap-1">
            <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-lg px-1.5 py-2 hover:bg-mist max-md:min-h-11">
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0"
                checked={item.done}
                onChange={(e) => {
                  const checked = e.target.checked;
                  void change(
                    "The checklist change wasn’t saved.",
                    (all) => all.map((i) => (i.id === item.id ? { ...i, done: checked } : i)),
                    () => send("PATCH", `/api/tasks/${taskId}/checklist/${item.id}`, { done: checked }),
                  );
                }}
              />
              <span className={`min-w-0 break-words ${item.done ? "text-slate line-through" : ""}`}>{item.body}</span>
            </label>
            <button
              type="button"
              className="btn-icon"
              aria-label={`Remove ${item.body}`}
              onClick={() =>
                void change(
                  "The item wasn’t removed.",
                  (all) => all.filter((i) => i.id !== item.id),
                  () => send("DELETE", `/api/tasks/${taskId}/checklist/${item.id}`),
                )
              }
            >
              <Trash2 aria-hidden className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          className="field min-w-0"
          aria-label="New checklist item"
          placeholder="Add a step"
          maxLength={500}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <button type="submit" className="btn btn-quiet" disabled={!body.trim()}>
          {error ? "Retry" : "Add"}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-1.5 text-sm text-rose">
          {error}
        </p>
      )}
    </section>
  );
}

type CommentsProps = { detail: TaskDetail; reload: () => Promise<void>; timeZone: string; addPerson: BoardState["addPerson"] };

function Comments({ detail, reload, timeZone, addPerson }: CommentsProps) {
  const me = useMe();
  const [body, setBody] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const newId = useRef(crypto.randomUUID());

  const submit = async () => {
    if (!body.trim()) return;
    if (!me && !name.trim()) return setError("Add your name so others know who wrote this.");
    setBusy(true);
    setError(null);
    try {
      const author = me ?? (await saveMe(name.trim()));
      addPerson(author);
      await send("POST", `/api/tasks/${detail.task.id}/comments`, { id: newId.current, authorId: author.id, body: body.trim() });
      newId.current = crypto.randomUUID();
      setBody("");
      await reload();
    } catch (err) {
      setError(`${messageOf(err)} Your comment wasn’t posted and is still here.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-8" aria-labelledby="comments-heading">
      <h3 id="comments-heading" className="font-semibold">
        Comments
      </h3>
      <p className="mt-0.5 text-sm text-slate">Comments never appear in reports.</p>
      <ul className="mt-3 space-y-4">
        {detail.comments.map((c) => (
          <li key={c.id}>
            <p className="text-sm">
              <span className="font-medium">{c.author}</span>
              <time dateTime={c.created_at} className="ml-2 text-slate">
                {formatTimestamp(c.created_at, timeZone)}
              </time>
            </p>
            <p className="mt-0.5 break-words whitespace-pre-wrap">{c.body}</p>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div>
          <label className="label" htmlFor="comment-body">
            Add a comment
          </label>
          <textarea
            id="comment-body"
            rows={2}
            maxLength={5000}
            className="field field-sizing-content min-h-16"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        {!me && body.trim() && (
          <div>
            <label className="label" htmlFor="comment-name">
              Your name
            </label>
            <input id="comment-name" className="field" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-rose">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-quiet" disabled={busy || !body.trim()}>
          {busy ? "Posting…" : error ? "Retry" : "Post comment"}
        </button>
      </form>
    </section>
  );
}
