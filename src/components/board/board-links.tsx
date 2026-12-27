"use client";

import { FolderGit2, Globe, Settings2, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { messageOf, send } from "@/lib/api";
import { linkLabel, parseHttpsUrl } from "@/lib/links";
import type { Board } from "@/lib/types";

export function BoardLinks({ board, onSaved }: { board: Board; onSaved: (board: Board) => void }) {
  const links = [
    { kind: "source" as const, name: "Source URL", href: board.sourceUrl, Icon: Globe },
    { kind: "repository" as const, name: "Repository", href: board.repositoryUrl, Icon: FolderGit2 },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 max-sm:gap-x-3">
      {links.map(
        ({ kind, name, href, Icon }) =>
          href && (
            <a
              key={kind}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-9 max-w-full items-center gap-1.5 text-[0.9375rem] text-slate hover:text-ink max-md:min-h-11"
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span className="max-sm:sr-only">{name}:</span>
              <span className="truncate font-medium text-ink underline decoration-edge underline-offset-4">{linkLabel(href, kind)}</span>
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          ),
      )}
      <Settings board={board} onSaved={onSaved} />
    </div>
  );
}

function Settings({ board, onSaved }: { board: Board; onSaved: (board: Board) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="flex min-h-9 items-center gap-1.5 rounded-control px-1.5 text-[0.9375rem] max-sm:min-w-11 max-sm:justify-center text-slate hover:bg-column-todo hover:text-ink max-md:min-h-11">
        <Settings2 aria-hidden className="size-4" />
        <span className="max-sm:sr-only">Board settings</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 animate-fade-in bg-ink/40" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 animate-fade-in overflow-y-auto overscroll-contain rounded-card bg-white p-5 shadow-lift">
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="text-lg font-semibold">{board.name} links</Dialog.Title>
            <Dialog.Close className="btn-icon -mt-1 -mr-1.5" aria-label="Close">
              <X aria-hidden className="size-[18px]" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mt-1 text-[0.9375rem] text-slate">
            Both are optional. They appear on this board and in its reports.
          </Dialog.Description>
          <LinksForm
            board={board}
            onSaved={(b) => {
              onSaved(b);
              setOpen(false);
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function LinksForm({ board, onSaved }: { board: Board; onSaved: (board: Board) => void }) {
  const [values, setValues] = useState({ sourceUrl: board.sourceUrl ?? "", repositoryUrl: board.repositoryUrl ?? "" });
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fields = [
    { key: "sourceUrl" as const, label: "Source URL", placeholder: "https://app.example.com" },
    { key: "repositoryUrl" as const, label: "Repository", placeholder: "https://github.com/team/project" },
  ];
  const invalid = (key: keyof typeof values) => values[key].trim() !== "" && !parseHttpsUrl(values[key]);
  return (
    <form
      noValidate
      className="mt-4 space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setChecked(true);
        const bad = fields.find((f) => invalid(f.key));
        if (bad) return document.getElementById(`link-${bad.key}`)?.focus();
        setBusy(true);
        setError(null);
        try {
          onSaved(
            await send<Board>("PATCH", `/api/boards/${board.id}`, {
              sourceUrl: values.sourceUrl || null,
              repositoryUrl: values.repositoryUrl || null,
            }),
          );
        } catch (err) {
          setError(messageOf(err));
          setBusy(false);
        }
      }}
    >
      {fields.map((f) => {
        const bad = checked && invalid(f.key);
        return (
          <div key={f.key}>
            <label className="label" htmlFor={`link-${f.key}`}>
              {f.label}
            </label>
            <input
              id={`link-${f.key}`}
              type="url"
              inputMode="url"
              className="field"
              placeholder={f.placeholder}
              value={values[f.key]}
              aria-invalid={bad}
              aria-describedby={bad ? `link-${f.key}-error` : undefined}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
            />
            {bad && (
              <p id={`link-${f.key}-error`} role="alert" className="mt-1.5 text-sm text-rose">
                Enter a full address that starts with https://
              </p>
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="text-sm text-rose">
          {error} The links weren’t saved.
        </p>
      )}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? "Saving…" : error ? "Retry" : "Save links"}
      </button>
    </form>
  );
}
