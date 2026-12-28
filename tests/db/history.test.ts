import { describe, expect, it } from "vitest";
import { buildReport } from "@/lib/server/report";
import { KONU, sandbox } from "./helpers";

// 2026-12-14 is a Monday. +05:30 is Asia/Kolkata.
const MON = "2026-12-14";
const TUE = "2026-12-15";
const WED = "2026-12-16";

describe("report history", () => {
  it("handles complete, reopen, complete again, then a rename and archive", () =>
    sandbox(async (t) => {
      const id = await t.add(`${MON}T09:00+05:30`, "Konu GIS", "Original title", { work_type: "feature", outcome: "Users can save." });
      await t.status(`${MON}T10:00+05:30`, id, "completed");
      await t.status(`${TUE}T10:00+05:30`, id, "in_progress");
      await t.db.query("update public.tasks set title = 'Renamed' where id = $1", [id]);
      await t.status(`${WED}T10:00+05:30`, id, "completed");
      await t.at(`${WED}T12:00+05:30`, "update public.tasks set archived_at = now() where id = $1", [id]);

      const monday = await t.report(KONU, MON, MON);
      expect(monday.completed).toMatchObject([{ title: "Original title", local_date: MON, outcome: "Users can save." }]);
      expect(monday.reopened).toEqual([]);

      const toTuesday = await t.report(KONU, MON, TUE);
      expect(toTuesday.completed).toEqual([]);
      expect(toTuesday.reopened).toMatchObject([{ task_id: id, local_date: TUE, status: "in_progress" }]);
      expect(toTuesday.started).toEqual([]);

      const toWednesday = await t.report(KONU, MON, WED);
      expect(toWednesday.completed).toMatchObject([{ title: "Renamed", local_date: WED }]);
      expect(toWednesday.reopened).toEqual([]);
    }));

  it("uses local midnight as the boundary", () =>
    sandbox(async (t) => {
      await t.add(`${MON}T23:59:59.999+05:30`, "Konu AI", "Last moment of Monday", { status: "completed" });
      await t.add(`${TUE}T00:00+05:30`, "Konu AI", "First moment of Tuesday", { status: "completed" });
      const titles = async (from: string, to: string) => (await t.report(KONU, from, to)).completed.map((c) => c.title);
      expect(await titles(MON, MON)).toEqual(["Last moment of Monday"]);
      expect(await titles(TUE, TUE)).toEqual(["First moment of Tuesday"]);
    }));

  it("keeps other modules out and reconciles every total", () =>
    sandbox(async (t) => {
      const types = ["feature", "improvement", "bug_fix", "other"];
      for (let i = 0; i < 24; i++)
        await t.add(`${i % 2 ? MON : TUE}T10:00+05:30`, KONU[i % 5], `Task ${i}`, { status: "completed", work_type: types[i % 4] });
      await t.add(`${MON}T10:00+05:30`, "DraperU", "Private to DraperU", { status: "completed" });
      await t.add(`${MON}T10:00+05:30`, "Landplan", "Private to Landplan", { status: "completed" });
      const data = await t.report(KONU, MON, TUE);
      expect(JSON.stringify(data)).not.toMatch(/Private to/);
      const report = buildReport(data, MON, TUE);
      expect(report.rows.map((r) => r.name)).toEqual(KONU);
      expect(report.rows[5]).toMatchObject({ name: "Konu HUB", total: 0 });
      expect(report.totals.total).toBe(24);
      expect(report.totals.feature + report.totals.improvement + report.totals.bug_fix + report.totals.other).toBe(24);
      const daily = report.days.flatMap((d) => d.boards.flatMap((b) => b.items));
      expect(daily).toHaveLength(24);
      expect(report.days.map((d) => d.count)).toEqual([12, 12]);
      expect(report.days[0].heading).toContain("Tuesday");
    }));

  it("leads with the highest priority features, newest first on ties", () =>
    sandbox(async (t) => {
      const add = (time: string, title: string, priority: string) =>
        t.add(time, "Konu GIS", title, { status: "completed", work_type: "feature", priority });
      await add(`${MON}T09:00+05:30`, "High, older", "high");
      await add(`${MON}T11:00+05:30`, "High, newer", "high");
      await add(`${MON}T12:00+05:30`, "Low", "low");
      await add(`${MON}T08:00+05:30`, "Urgent", "urgent");
      const report = buildReport(await t.report(KONU, MON, MON), MON, MON);
      expect(report.highlights.map((h) => h.title)).toEqual(["Urgent", "High, newer", "High, older"]);
      expect(report.moreFeatures).toBe(1);
    }));

  it("lists upcoming work with owner, due date and board links", () =>
    sandbox(async (t) => {
      await t.db.query("update public.boards set repository_url = 'https://github.com/acme/gis' where slug = 'gis'");
      const person = (await t.db.query("insert into public.people (workspace_id, name) select id, 'Test Owner' from public.workspaces returning id"))
        .rows[0].id;
      await t.add(`${MON}T09:00+05:30`, "Konu GIS", "Queued", {
        due_date: "2026-01-01",
        assignee_id: person,
        description: "Compare plots side by side. Internal detail.",
      });
      await t.add(`${MON}T09:00+05:30`, "Konu GIS", "Active", { status: "in_progress", outcome: "Users can export maps." });
      const report = buildReport(await t.report(KONU, MON, MON), MON, MON);
      expect(report.next.groups.map((g) => g.heading)).toEqual(["In progress now", "Up next"]);
      expect(report.next.groups[0].items[0]).toMatchObject({ title: "Active", note: "Users can export maps." });
      expect(report.next.groups[1].items[0]).toMatchObject({ note: "Compare plots side by side.", overdue: true });
      expect(report.next.groups[1].items[0].detail).toContain("Owner: Test Owner");
      expect(report.links).toEqual([{ board: "Konu GIS", links: [{ kind: "Repository", label: "acme/gis", url: "https://github.com/acme/gis" }] }]);
      expect(report.outlook).toMatch(/1\stask is past the due date/);
    }));

  it("separates an empty period, missing history and unknown dates", () =>
    sandbox(async (t) => {
      const empty = buildReport(await t.report(KONU, MON, TUE), MON, TUE);
      expect(empty.emptyMessage).toBe("No completed work recorded for this period.");
      expect(empty.historyNote).toBeNull();

      await t.db.query("update public.workspaces set history_started_at = $1", [`${TUE}T09:00+05:30`]);
      expect(buildReport(await t.report(KONU, MON, MON), MON, MON).emptyMessage).toMatch(/No history is available.*15 Dec 2026/);
      const partial = buildReport(await t.report(KONU, MON, TUE), MON, TUE);
      expect(partial.historyNote).toMatch(/15 Dec 2026/);

      await t.add("unknown", "Konu HUB", "Imported without a date", { status: "completed" });
      const undated = buildReport(await t.report(KONU, MON, TUE), MON, TUE);
      expect(undated.totals.total).toBe(0);
      expect(undated.undated).toMatchObject([{ title: "Imported without a date" }]);
    }));

  it("rejects bad ranges and unknown boards", () =>
    sandbox(async (t) => {
      const ids = [await t.board("DraperU")];
      const call = "select public.report_data($1, $2, $3)";
      expect(await t.fails(call, [ids, TUE, MON])).toMatch(/on or before/);
      expect(await t.fails(call, [ids, MON, "2999-01-01"])).toMatch(/future/);
      expect(await t.fails(call, [["00000000-0000-4000-8000-000000000000"], MON, TUE])).toMatch(/Unknown board/);
      expect(await t.fails(call, [[], MON, TUE])).toMatch(/Unknown board/);
    }));
});
