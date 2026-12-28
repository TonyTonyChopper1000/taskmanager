"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { STATUS_LABEL, type Status, type Task } from "@/lib/types";
import { StatusIcon } from "../status";
import type { FailedCreate } from "./use-board";

const TINT: Record<Status, string> = {
  not_started: "bg-column-todo",
  in_progress: "bg-column-doing",
  completed: "bg-column-done",
};

type ColumnProps = {
  status: Status;
  tasks: Task[];
  total: number;
  filtered: boolean;
  shownOnPhone: boolean;
  isTarget: boolean;
  composing: boolean;
  /** Changes on each request to add, so an open form takes focus again. */
  composeRequest: number;
  failed: FailedCreate[];
  onCompose: (open: boolean) => void;
  onCreate: (title: string) => void;
  onRetry: (failed: FailedCreate) => void;
  onDiscard: (id: string) => void;
  onClearFilters: () => void;
  children: React.ReactNode;
};

export function Column(props: ColumnProps) {
  const { status, tasks, total, filtered, shownOnPhone, isTarget, composing, failed } = props;
  const { setNodeRef } = useDroppable({ id: status });
  const headingId = useId();
  return (
    <section
      ref={setNodeRef}
      id={`column-${status}`}
      aria-labelledby={headingId}
      className={`min-h-0 min-w-0 flex-col rounded-card p-2.5 md:flex ${shownOnPhone ? "flex" : "hidden"} ${TINT[status]} ${isTarget ? "outline-2 outline-draperu" : ""}`}
    >
      <header className="flex items-center gap-1.5 pb-2 pl-1.5 max-md:hidden">
        <StatusIcon status={status} />
        <h2 id={headingId} className="min-w-0 truncate text-[0.9375rem] font-semibold lg:text-base">
          {STATUS_LABEL[status]}
        </h2>
        <span className="text-sm text-slate tabular-nums">
          {filtered ? `${tasks.length} of ${total}` : total}
          <span className="sr-only"> tasks</span>
        </span>
        <button
          type="button"
          className="btn-icon -mr-0.5 ml-auto max-lg:size-8"
          aria-label={`Add task to ${STATUS_LABEL[status]}`}
          onClick={() => props.onCompose(true)}
        >
          <Plus aria-hidden className="size-[18px]" />
        </button>
      </header>
      {/* From tablet up the column keeps its height and only this part scrolls. The side margins put the scrollbar in the column's padding. */}
      <div data-column-scroll className="flex flex-1 flex-col md:-mx-2.5 md:min-h-0 md:overflow-y-auto md:px-2.5 md:[scrollbar-width:thin]">
        {composing && <Composer key={props.composeRequest} status={status} onCreate={props.onCreate} onClose={() => props.onCompose(false)} />}
        {failed.map((f) => (
          <div key={f.id} role="alert" className="mb-2 shrink-0 rounded-panel border border-rose bg-rose-soft p-3 text-[0.9375rem]">
            <p className="font-medium break-words">{f.title}</p>
            <p className="mt-0.5 text-sm text-rose">Not added. {f.message}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" className="btn btn-primary" onClick={() => props.onRetry(f)}>
                Retry
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => props.onDiscard(f.id)}>
                Discard
              </button>
            </div>
          </div>
        ))}
        <SortableContext id={status} items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          <ul className="flex flex-1 flex-col gap-2">{props.children}</ul>
        </SortableContext>
        {tasks.length === 0 && !composing && failed.length === 0 && (
          <div className="-mt-0 flex min-h-40 flex-1 flex-col items-center justify-center rounded-panel border border-dashed border-edge/60 px-4 py-8 text-center text-[0.9375rem] text-slate">
            {filtered && total > 0 ? (
              <>
                <p>No tasks here match your search or filters.</p>
                <button type="button" className="mt-1 min-h-10 font-medium text-ink underline underline-offset-4" onClick={props.onClearFilters}>
                  Clear filters
                </button>
              </>
            ) : (
              <p>
                {status === "completed" ? "Nothing completed yet." : status === "in_progress" ? "Nothing in progress." : "No tasks waiting."}{" "}
                <span className="max-md:hidden">Drop a task here.</span>
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Composer({ status, onCreate, onClose }: { status: Status; onCreate: (title: string) => void; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.form?.scrollIntoView({ block: "nearest" });
  }, []);
  const submit = () => {
    if (!title.trim()) return input.current?.focus();
    onCreate(title.trim());
    setTitle("");
    input.current?.focus();
  };
  return (
    <form
      className="mb-2 shrink-0 rounded-panel border border-edge bg-white p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={id} className="label">
        New task in {STATUS_LABEL[status]}
      </label>
      <textarea
        id={id}
        ref={input}
        rows={2}
        maxLength={300}
        value={title}
        placeholder="What needs doing?"
        className="field resize-none"
        onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
          if (e.key === "Escape") onClose();
        }}
      />
      <div className="mt-2 flex items-center gap-2">
        <button type="submit" className="btn btn-primary" disabled={!title.trim()}>
          Add task
        </button>
        <button type="button" className="btn-icon ml-auto" aria-label="Close" onClick={onClose}>
          <X aria-hidden className="size-[18px]" />
        </button>
      </div>
    </form>
  );
}
