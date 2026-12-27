"use client";

import { CalendarDays, Download, RotateCw } from "lucide-react";
import { Popover } from "radix-ui";
import { useId, useRef, useState } from "react";
import { messageOf, request } from "@/lib/api";
import { formatRange, periodProblem, PRESET_LABEL, PRESETS, presetPeriod, todayIn, type Period, type Preset } from "@/lib/dates";

type Scope = { id: string; name: string };
type State = { kind: "idle" } | { kind: "preparing" } | { kind: "failed"; message: string };

/**
 * One click downloads the PDF for the scope shown beside the button. Dates and
 * boards are chosen here only; board search and filters never reach the report.
 */
export function ReportControl({ boards, timeZone, compact = false }: { boards: Scope[]; timeZone: string; compact?: boolean }) {
  const id = useId();
  const [preset, setPreset] = useState<Preset>("last7");
  const [custom, setCustom] = useState<Period | null>(null);
  const [selected, setSelected] = useState<string[]>(() => boards.map((b) => b.id));
  const [state, setState] = useState<State>({ kind: "idle" });
  const busy = useRef(false);

  const choosable = boards.length > 1;
  const today = todayIn(timeZone);
  const currentPeriod = (now: string): Period => (preset === "custom" ? (custom ?? presetPeriod("last7", now)) : presetPeriod(preset, now));
  const period = currentPeriod(today);
  const problem = periodProblem(period, today) ?? (selected.length === 0 ? "Choose at least one board." : null);
  const scope = !choosable
    ? boards[0].name
    : selected.length === boards.length
      ? `All ${boards.length} boards`
      : selected.length === 1
        ? boards.find((b) => b.id === selected[0])!.name
        : `${selected.length} of ${boards.length} boards`;

  async function download() {
    if (busy.current || problem) return;
    busy.current = true;
    setState({ kind: "preparing" });
    try {
      // Read the date again so a page left open past midnight reports the right days.
      const { from, to } = currentPeriod(todayIn(timeZone));
      const response = await request(`/api/report?${new URLSearchParams({ boards: selected.join(","), from, to })}`, {
        signal: AbortSignal.timeout(60_000),
      });
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "Progress.pdf";
      const url = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setState({ kind: "idle" });
    } catch (error) {
      setState({ kind: "failed", message: messageOf(error) });
    } finally {
      busy.current = false;
    }
  }

  const failed = state.kind === "failed";
  const preparing = state.kind === "preparing";

  return (
    <div className={`flex flex-wrap items-center gap-y-2 ${compact ? "gap-x-2 md:justify-end" : "gap-x-3"}`}>
      <button
        type="button"
        className={`btn ${compact ? "btn-quiet max-sm:px-3" : "btn-primary max-sm:w-full"}`}
        onClick={download}
        aria-disabled={preparing || Boolean(problem)}
        aria-describedby={`${id}-scope`}
      >
        {failed ? <RotateCw aria-hidden className="size-4" /> : <Download aria-hidden className="size-4" />}
        {preparing ? "Preparing PDF…" : failed ? "Retry download" : "Download report"}
      </button>
      <Popover.Root onOpenChange={(open) => !open && failed && setState({ kind: "idle" })}>
        <Popover.Trigger
          className="flex min-h-10 items-center gap-1.5 rounded-control px-1.5 text-left text-sm text-slate hover:bg-column-todo hover:text-ink max-md:min-h-11"
          aria-label={`Change report ${choosable ? "dates and boards" : "dates"}. Now ${formatRange(period.from, period.to)}, ${scope}`}
        >
          <CalendarDays aria-hidden className="size-4 shrink-0" />
          <span id={`${id}-scope`}>
            <span className="font-medium text-ink underline decoration-edge underline-offset-4" suppressHydrationWarning>
              {formatRange(period.from, period.to)}
            </span>
            {choosable && <span className="block">{scope}</span>}
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            align="start"
            sideOffset={8}
            collisionPadding={16}
            aria-label="Report dates and boards"
            className={`menu max-h-[var(--radix-popover-content-available-height)] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain p-4 ${choosable ? "w-[26rem]" : "w-80"}`}
          >
            {/* Side by side, so the whole panel fits without scrolling. */}
            <div className={choosable ? "grid grid-cols-2 gap-x-3" : ""}>
              <fieldset>
                <legend className="label">Dates</legend>
                {PRESETS.map((p) => (
                  <label key={p} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 hover:bg-mist max-md:min-h-11">
                    <input
                      type="radio"
                      name={`${id}-preset`}
                      checked={preset === p}
                      onChange={() => {
                        if (p === "custom") setCustom(period);
                        setPreset(p);
                      }}
                      className="size-4"
                    />
                    {PRESET_LABEL[p]}
                  </label>
                ))}
              </fieldset>
              {choosable && (
                <fieldset>
                  <legend className="sr-only">Boards</legend>
                  <div className="mb-1.5 flex h-5 items-center justify-between">
                    <span aria-hidden className="text-sm font-medium">
                      Boards
                    </span>
                    {selected.length < boards.length && (
                      <button
                        type="button"
                        className="min-h-8 rounded-lg px-1 text-sm font-medium underline underline-offset-4"
                        onClick={() => setSelected(boards.map((b) => b.id))}
                      >
                        Select all
                      </button>
                    )}
                  </div>
                  {boards.map((b) => (
                    <label key={b.id} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 hover:bg-mist max-md:min-h-11">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={selected.includes(b.id)}
                        onChange={(e) => setSelected(boards.map((x) => x.id).filter((x) => (x === b.id ? e.target.checked : selected.includes(x))))}
                      />
                      {b.name}
                    </label>
                  ))}
                </fieldset>
              )}
            </div>
            {preset === "custom" && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {(["from", "to"] as const).map((edge) => (
                  <label key={edge} className="text-sm font-medium">
                    {edge === "from" ? "Start date" : "End date"}
                    <input
                      type="date"
                      max={today}
                      value={period[edge]}
                      aria-invalid={Boolean(periodProblem(period, today))}
                      aria-describedby={`${id}-problem`}
                      onChange={(e) => setCustom({ ...period, [edge]: e.target.value })}
                      className="field mt-1 px-2"
                    />
                  </label>
                ))}
              </div>
            )}
            <p id={`${id}-problem`} role="alert" className="mt-3 text-sm text-rose empty:hidden">
              {problem}
            </p>
            <Popover.Close className="btn btn-quiet mt-3 w-full">Done</Popover.Close>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <p role="status" className={failed || problem ? "w-full text-sm text-rose" : "sr-only"}>
        {failed ? `${state.message} The report wasn’t downloaded.` : preparing ? "Preparing PDF" : problem}
      </p>
    </div>
  );
}
