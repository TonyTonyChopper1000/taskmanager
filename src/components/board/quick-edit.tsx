"use client";

import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { messageOf } from "@/lib/api";
import { WORK_TYPE_LABEL, WORK_TYPES, type Task, type TaskPatch, type WorkType } from "@/lib/types";

export const OUTCOME_HINT = "What can someone do now?";

type Props = { task: Task; onSave: (patch: TaskPatch) => Promise<void>; onClose: () => void };

/** Work type and outcome, editable straight from a card. */
export function QuickEdit({ task, onSave, onClose }: Props) {
  const [workType, setWorkType] = useState<WorkType>(task.work_type);
  const [outcome, setOutcome] = useState(task.outcome ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog.Root open onOpenChange={(open) => !open && !busy && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-ink/40" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            document.querySelector<HTMLElement>(`[data-task="${task.id}"]`)?.focus();
          }}
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 animate-fade-in overflow-y-auto overscroll-contain rounded-card bg-white p-5 shadow-lift"
        >
          <div className="flex items-start gap-3">
            <Dialog.Title className="min-w-0 flex-1 text-lg leading-snug font-semibold break-words">{task.title}</Dialog.Title>
            <Dialog.Close className="btn-icon -mt-1 -mr-1.5" aria-label="Close" disabled={busy}>
              <X aria-hidden className="size-[18px]" />
            </Dialog.Close>
          </div>
          <form
            className="mt-4 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await onSave({ work_type: workType, outcome: outcome.trim() || null });
                onClose();
              } catch (err) {
                setError(messageOf(err));
                setBusy(false);
              }
            }}
          >
            <div>
              <label className="label" htmlFor="quick-type">
                Work type
              </label>
              <select id="quick-type" className="field" value={workType} onChange={(e) => setWorkType(e.target.value as WorkType)}>
                {WORK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {WORK_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="quick-outcome">
                What changed?
              </label>
              <textarea
                id="quick-outcome"
                rows={3}
                maxLength={1000}
                className="field"
                value={outcome}
                aria-describedby="quick-hint"
                onChange={(e) => setOutcome(e.target.value)}
              />
              <p id="quick-hint" className="mt-1.5 text-sm text-slate">
                {OUTCOME_HINT} One plain sentence works best in the report.
              </p>
              {task.status === "completed" && <SnapshotNote />}
            </div>
            {error && (
              <p role="alert" className="text-sm text-rose">
                {error} Your text is still here.
              </p>
            )}
            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              {busy ? "Saving…" : error ? "Retry" : "Save"}
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Reports use what was recorded at completion, so later edits need a fresh completion to count. */
export function SnapshotNote() {
  return (
    <p className="mt-1.5 text-sm text-slate">
      Reports keep the details from the moment this was completed. To report a new version, move it out of Completed and back.
    </p>
  );
}
