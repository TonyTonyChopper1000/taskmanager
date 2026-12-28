import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sandbox, connect, type Sandbox } from "./helpers";

const order = async (t: Sandbox, status: string) =>
  (await t.db.query("select title from public.tasks where status = $1 and archived_at is null order by position, id", [status])).rows
    .map((r) => r.title)
    .join("");

describe("fixed structure", () => {
  it("allows only the eight boards and three modules", () =>
    sandbox(async (t) => {
      const insert = "insert into public.boards (workspace_id, module_slug, slug, name, position) select id, $1, $2, $3, 9 from public.workspaces";
      expect(await t.fails(insert, ["konu", "konu", "KONU"])).toMatch(/boards_fixed_destinations/);
      expect(await t.fails(insert, ["konu", "gis", "Konu GIS"])).toMatch(/unique/);
      expect(await t.fails("insert into public.modules values ('other', 'Other', 4)")).toMatch(/check/);
      expect(await t.fails("update public.boards set name = 'X' where slug = 'gis'")).toMatch(/fixed/);
      expect(await t.fails("delete from public.boards")).toMatch(/not allowed/);
    }));

  it("re-seeds without touching tasks or edited links", () =>
    sandbox(async (t) => {
      await t.db.query("update public.boards set source_url = 'https://example.com' where slug = 'gis'");
      const id = await t.add("2026-12-14T09:00Z", "Konu GIS", "Keep me");
      await t.db.query(readFileSync("supabase/seed.sql", "utf8"));
      const { rows } = await t.db.query("select count(*)::int as n, max(source_url) as url from public.boards");
      expect(rows[0]).toEqual({ n: 8, url: "https://example.com" });
      expect((await t.db.query("select 1 from public.tasks where id = $1", [id])).rowCount).toBe(1);
      expect((await t.db.query("select 1 from public.workspaces")).rowCount).toBe(1);
    }));

  it("keeps history immutable and tasks on their board", () =>
    sandbox(async (t) => {
      const id = await t.add("2026-12-14T09:00Z", "Konu GIS", "A");
      expect(await t.fails("update public.task_status_events set title = 'x'")).toMatch(/not allowed/);
      expect(await t.fails("delete from public.task_status_events")).toMatch(/not allowed/);
      expect(await t.fails("truncate public.task_status_events")).toMatch(/not allowed/);
      expect(await t.fails("update public.tasks set board_id = $2 where id = $1", [id, await t.board("Konu AI")])).toMatch(/cannot change board/);
    }));
});

describe("moving", () => {
  it("saves status and position together and records one event", () =>
    sandbox(async (t) => {
      const ids: Record<string, string> = {};
      for (const [i, x] of ["A", "B", "C"].entries()) ids[x] = await t.add("2026-12-14T09:00Z", "Konu GIS", x, { position: i });
      ids.D = await t.add("2026-12-14T09:00Z", "Konu GIS", "D", { status: "in_progress" });
      const events = async () => (await t.db.query("select count(*)::int as n from public.task_status_events")).rows[0].n;
      const before = await events();
      await t.db.query("select public.move_task($1, 'in_progress', $2)", [ids.B, ids.D]);
      expect([await order(t, "not_started"), await order(t, "in_progress")]).toEqual(["AC", "BD"]);
      expect(await events()).toBe(before + 1);
      await t.db.query("select public.move_task($1, 'not_started', $2)", [ids.C, ids.A]);
      expect(await order(t, "not_started")).toBe("CA");
      expect(await events()).toBe(before + 1);
    }));

  it("retries a create without duplicating it, and undoes an archive", () =>
    sandbox(async (t) => {
      const board = await t.board("Konu GIS");
      const id = "11111111-1111-4111-8111-111111111111";
      for (let i = 0; i < 2; i++) await t.db.query("select public.create_task($1, $2, 'Once', 'completed')", [id, board]);
      expect(await order(t, "completed")).toBe("Once");
      const counts = async () => (await t.db.query("select total_count::int as n from public.board_counts() where board_id = $1", [board])).rows[0].n;
      await t.db.query("select public.set_task_archived($1, true)", [id]);
      expect(await counts()).toBe(0);
      await t.db.query("select public.set_task_archived($1, false)", [id]);
      expect(await counts()).toBe(1);
    }));

  it("gives simultaneous reorders one consistent order", async () => {
    const [a, b] = await Promise.all([connect(), connect()]);
    const board = (await a.query("select id from public.boards where slug = 'hub'")).rows[0].id;
    const ids = (await a.query("select gen_random_uuid() as id from generate_series(1, 4)")).rows.map((r) => r.id);
    try {
      for (const id of ids) await a.query("select public.create_task($1, $2, 'Race', 'in_progress')", [id, board]);
      await Promise.all(
        Array.from({ length: 12 }, (_, i) => (i % 2 ? a : b).query("select public.move_task($1, 'in_progress', $2)", [ids[i % 4], ids[(i + 1) % 4]])),
      );
      const { rows } = await a.query("select position from public.tasks where id = any ($1) order by position", [ids]);
      expect(new Set(rows.map((r) => r.position)).size).toBe(4);
    } finally {
      // These rows were created here; history protection is lifted only for them, on a local database.
      await a.query("begin; set local session_replication_role = replica");
      await a.query("delete from public.task_status_events where task_id = any ($1)", [ids]);
      await a.query("delete from public.tasks where id = any ($1)", [ids]);
      await a.query("commit");
      await Promise.all([a.end(), b.end()]);
    }
  });
});

describe("access", () => {
  const tables = ["workspaces", "people", "modules", "boards", "tasks", "checklist_items", "comments", "task_status_events"];
  it.each(["anon", "authenticated"])("gives the %s role nothing", (role) =>
    sandbox(async (t) => {
      const board = await t.board("Konu GIS");
      await t.db.query(`set local role ${role}`);
      for (const table of tables) expect(await t.fails(`select * from public.${table}`)).toMatch(/permission denied/);
      expect(await t.fails("select public.board_tasks($1)", [board])).toMatch(/permission denied/);
      expect(await t.fails("select * from public.board_counts()")).toMatch(/permission denied/);
      expect(await t.fails("select public.report_data($1, '2026-12-01', '2026-12-02')", [[board]])).toMatch(/permission denied/);
      expect(await t.fails("select public.signal_board($1)", [board])).toMatch(/permission denied/);
    }),
  );

  it("limits the server key to what the app does", () =>
    sandbox(async (t) => {
      await t.db.query("set local role service_role");
      expect(await t.fails("delete from public.tasks")).toMatch(/permission denied/);
      expect(await t.fails("update public.boards set name = 'x'")).toMatch(/permission denied/);
      expect(await t.fails("insert into public.modules values ('konu', 'x', 9)")).toMatch(/permission denied/);
      expect(await t.fails("insert into public.task_status_events default values")).toMatch(/permission denied/);
      expect(await t.fails("update public.task_status_events set title = 'x'")).toMatch(/permission denied/);
    }));
});
