"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CalendarClock, CalendarDays, CircleUserRound, Flag, GripVertical, ListChecks, SquarePen } from "lucide-react";
import { formatDay } from "@/lib/dates";
import { PRIORITY_LABEL, WORK_TYPE_LABEL, type Task } from "@/lib/types";
import { TaskMenu, type TaskMenuProps } from "./task-menu";

type CardProps = { task: Task; assignee: string | null; today: string };
type SortableProps = CardProps & { onOpen: () => void; menu: Omit<TaskMenuProps, "task"> };

export function SortableCard({ task, assignee, today, onOpen, menu }: SortableProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  const { onKeyDown, ...pointer } = listeners ?? {};
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className="relative list-none">
      {isDragging ? (
        // Marks where the card will land.
        <div className="rounded-panel border-2 border-dashed border-draperu bg-draperu-soft">
          <div className="invisible">
            <CardBody task={task} assignee={assignee} today={today} />
          </div>
        </div>
      ) : (
        <article
          {...pointer}
          className="relative rounded-panel border border-line bg-white shadow-card transition-colors duration-150 hover:border-edge"
        >
          <CardBody
            task={task}
            assignee={assignee}
            today={today}
            onOpen={onOpen}
            onAddOutcome={menu.onQuickEdit}
            controls={
              <div className="relative z-[1] -mt-1.5 -mr-2 -mb-2 flex shrink-0">
                <button
                  type="button"
                  ref={setActivatorNodeRef}
                  {...attributes}
                  onKeyDown={onKeyDown as React.KeyboardEventHandler | undefined}
                  className="btn-icon w-7 cursor-grab max-md:hidden"
                  aria-label={`Drag ${task.title}`}
                >
                  <GripVertical aria-hidden className="size-4" />
                </button>
                <TaskMenu task={task} {...menu} />
              </div>
            }
          />
        </article>
      )}
    </li>
  );
}

/** The copy that follows the pointer. */
export function DragPreview(props: CardProps) {
  return (
    <div className="cursor-grabbing rounded-panel border border-draperu bg-white shadow-lift">
      <CardBody {...props} />
    </div>
  );
}

function CardBody({
  task,
  assignee,
  today,
  onOpen,
  onAddOutcome,
  controls,
}: CardProps & { onOpen?: () => void; onAddOutcome?: () => void; controls?: React.ReactNode }) {
  const overdue = task.due_date !== null && task.due_date < today && task.status !== "completed";
  const meta = "inline-flex items-center gap-1 whitespace-nowrap";
  // Asked for while work is under way, because reports use what is recorded at completion.
  const needsOutcome = task.status === "in_progress" && !task.outcome;
  return (
    <div className="p-3.5">
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-[0.9375rem] leading-snug font-medium text-pretty">
          {onOpen ? (
            <button
              type="button"
              data-task={task.id}
              onClick={onOpen}
              className="line-clamp-4 w-full rounded text-left break-words after:absolute after:inset-0 after:rounded-panel"
            >
              {task.title}
            </button>
          ) : (
            <span className="line-clamp-4 break-words">{task.title}</span>
          )}
        </h3>
        {controls ?? <span className="h-5.5 w-14 shrink-0" />}
      </div>
      {task.description && <p className="mt-1 line-clamp-2 text-sm break-words text-slate">{task.description}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-slate empty:hidden">
        {task.priority === "urgent" && (
          <span className={`${meta} rounded-md bg-rose-soft px-1.5 py-0.5 font-medium text-rose`}>
            <Flag aria-hidden className="size-3.5" />
            Urgent
          </span>
        )}
        {(task.priority === "high" || task.priority === "low") && <span>{PRIORITY_LABEL[task.priority]} priority</span>}
        {task.work_type !== "other" && <span>{WORK_TYPE_LABEL[task.work_type]}</span>}
        {task.due_date && (
          <span className={`${meta} ${overdue ? "font-medium text-rose" : ""}`} suppressHydrationWarning>
            {overdue ? <CalendarClock aria-hidden className="size-3.5" /> : <CalendarDays aria-hidden className="size-3.5" />}
            {overdue ? "Overdue, " : "Due "}
            {formatDay(task.due_date, task.due_date.slice(0, 4) !== today.slice(0, 4))}
          </span>
        )}
        {task.checklist_total > 0 && (
          <span className={`${meta} tabular-nums`}>
            <ListChecks aria-hidden className="size-3.5" />
            <span className="sr-only">Checklist: </span>
            {task.checklist_done} of {task.checklist_total}
          </span>
        )}
        {assignee && (
          <span className={`${meta} min-w-0`}>
            <CircleUserRound aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only">Assigned to </span>
            <span className="truncate">{assignee}</span>
          </span>
        )}
      </div>
      {needsOutcome && (
        <button
          type="button"
          tabIndex={onAddOutcome ? undefined : -1}
          onClick={onAddOutcome}
          className="relative z-[1] mt-2 -mb-1 flex min-h-8 items-center gap-1.5 rounded-lg text-[0.8125rem] font-medium text-draperu underline-offset-4 hover:underline max-md:min-h-11"
        >
          <SquarePen aria-hidden className="size-3.5" />
          Add what changed
        </button>
      )}
    </div>
  );
}
