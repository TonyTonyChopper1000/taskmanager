"use client";

import { LayoutGrid, UserRound, WifiOff } from "lucide-react";
import Link from "next/link";
import { Popover } from "radix-ui";
import { useState, useSyncExternalStore } from "react";
import { messageOf } from "@/lib/api";
import { saveMe, useMe } from "./identity";

function useOnline() {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener("online", notify);
      window.addEventListener("offline", notify);
      return () => {
        window.removeEventListener("online", notify);
        window.removeEventListener("offline", notify);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

export function TopBar({ children }: { children?: React.ReactNode }) {
  const online = useOnline();
  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center gap-3 px-4 md:px-8">
          <Link href="/" className="flex min-h-11 min-w-11 items-center gap-2 rounded-control font-semibold">
            <LayoutGrid aria-hidden className="size-5" />
            <span className={children ? "max-sm:sr-only" : ""}>Home</span>
          </Link>
          <div className="flex min-w-0 flex-1 justify-center">{children}</div>
          <Profile />
        </div>
      </header>
      {!online && (
        <p role="status" className="flex items-center justify-center gap-2 bg-ink px-4 py-2 text-center text-sm text-white">
          <WifiOff aria-hidden className="size-4 shrink-0" />
          You’re offline. You can keep reading, but changes won’t save until you reconnect.
        </p>
      )}
    </>
  );
}

function Profile() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const initials = me?.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => [...w][0])
    .join("")
    .toUpperCase();
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={me ? `Your profile, ${me.name}` : "Your profile, no name set"}
        className="flex size-10 shrink-0 items-center justify-center rounded-full border border-line bg-mist text-sm font-semibold text-ink hover:border-edge max-md:size-11"
      >
        {initials || <UserRound aria-hidden className="size-5 text-slate" />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={16} className="menu w-80 max-w-[calc(100vw-2rem)] p-4">
          <NameForm initial={me?.name ?? ""} onDone={() => setOpen(false)} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function NameForm({ initial, onDone }: { initial: string; onDone: () => void }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return setError("Enter a name.");
        setBusy(true);
        setError(null);
        try {
          await saveMe(name.trim());
          onDone();
        } catch (err) {
          setError(`${messageOf(err)} Your name wasn’t saved.`);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="label" htmlFor="profile-name">
        Your name
      </label>
      <input
        id="profile-name"
        className="field"
        value={name}
        maxLength={80}
        autoComplete="name"
        aria-invalid={Boolean(error)}
        aria-describedby="profile-help"
        onChange={(e) => setName(e.target.value)}
      />
      <p id="profile-help" className={`mt-2 text-sm ${error ? "text-rose" : "text-slate"}`} role={error ? "alert" : undefined}>
        {error ?? "Shown on your comments and the tasks you add. This browser remembers it."}
      </p>
      <button type="submit" className="btn btn-primary mt-3 w-full" disabled={busy}>
        {busy ? "Saving…" : "Save name"}
      </button>
    </form>
  );
}
