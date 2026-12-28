"use client";

import { Archive, ArrowDown, ArrowUp, Check, Link2, MoreHorizontal, SquarePen } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { STATUS_LABEL, STATUSES, type Status, type Task } from "@/lib/types";
import { StatusIcon } from "../status";

export type TaskMenuProps = {
  task: Task;
  onMove: (status: Status) => void;
  onStep: (direction: -1 | 1) => void;
  canStep: { up: boolean; down: boolean };
  onQuickEdit: () => void;
  onCopyLink: () => void;
  onArchive: () => void;
};

/** Everything dragging does, plus the common card actions, for touch and keyboard. */
export function TaskMenu({ task, onMove, onStep, canStep, onQuickEdit, onCopyLink, onArchive }: TaskMenuProps) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className="btn-icon" aria-label={`Actions for ${task.title}`}>
        <MoreHorizontal aria-hidden className="size-[18px]" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={12}
          className="menu max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto overscroll-contain"
        >
          <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-sm text-slate">Move to</DropdownMenu.Label>
          {STATUSES.map((s) => (
            <DropdownMenu.Item key={s} className="menu-item" disabled={s === task.status} onSelect={() => onMove(s)}>
              <StatusIcon status={s} />
              {STATUS_LABEL[s]}
              {s === task.status && <Check aria-label="Current column" className="ml-auto size-4" />}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="mx-1 my-1.5 h-px bg-line" />
          <DropdownMenu.Item className="menu-item" disabled={!canStep.up} onSelect={() => onStep(-1)}>
            <ArrowUp aria-hidden className="size-4 text-slate" />
            Move up
          </DropdownMenu.Item>
          <DropdownMenu.Item className="menu-item" disabled={!canStep.down} onSelect={() => onStep(1)}>
            <ArrowDown aria-hidden className="size-4 text-slate" />
            Move down
          </DropdownMenu.Item>
          <DropdownMenu.Separator className="mx-1 my-1.5 h-px bg-line" />
          <DropdownMenu.Item className="menu-item" onSelect={onQuickEdit}>
            <SquarePen aria-hidden className="size-4 text-slate" />
            Edit “What changed?”
          </DropdownMenu.Item>
          <DropdownMenu.Item className="menu-item" onSelect={onCopyLink}>
            <Link2 aria-hidden className="size-4 text-slate" />
            Copy link
          </DropdownMenu.Item>
          <DropdownMenu.Item className="menu-item" onSelect={onArchive}>
            <Archive aria-hidden className="size-4 text-slate" />
            Archive
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
