import { randomUUID } from "node:crypto";
import pg from "pg";
import type { ReportData } from "@/lib/server/queries";

pg.types.setTypeParser(1082, (v) => v);
const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("Database tests only run against a local database.");

/** Runs inside a transaction that is always rolled back. */
export async function sandbox(run: (t: Sandbox) => Promise<void>) {
  const client = new pg.Client(url);
  await client.connect();
  try {
    await client.query("begin");
    // A clean slate for this transaction only.
    await client.query("set local session_replication_role = replica");
    await client.query(
      "delete from public.task_status_events; delete from public.comments; delete from public.checklist_items; delete from public.tasks",
    );
    await client.query("set local session_replication_role = origin");
    await client.query("update public.workspaces set history_started_at = '2020-01-01', time_zone = 'Asia/Kolkata'");
    await client.query("update public.boards set source_url = null, repository_url = null");
    await run(new Sandbox(client));
  } finally {
    await client.query("rollback").catch(() => {});
    await client.end();
  }
}

export const connect = async () => {
  const client = new pg.Client(url);
  await client.connect();
  return client;
};

export class Sandbox {
  constructor(readonly db: pg.Client) {}
  async board(name: string): Promise<string> {
    return (await this.db.query("select id from public.boards where name = $1", [name])).rows[0].id;
  }
  /** Runs a change as if it happened at `time`, given with its UTC offset. */
  async at(time: string, sql: string, values: unknown[] = []) {
    await this.db.query("select set_config('app.import_event_time', $1, true)", [time]);
    const result = await this.db.query(sql, values);
    await this.db.query("select set_config('app.import_event_time', '', true)");
    return result;
  }
  async add(time: string, boardName: string, title: string, fields: Record<string, unknown> = {}): Promise<string> {
    const id = randomUUID();
    const all: Record<string, unknown> = { id, board_id: await this.board(boardName), title, ...fields };
    const keys = Object.keys(all);
    await this.at(
      time,
      `insert into public.tasks (workspace_id, ${keys.join(", ")}) select id, ${keys.map((_, i) => `$${i + 1}`).join(", ")} from public.workspaces limit 1`,
      Object.values(all),
    );
    return id;
  }
  status(time: string, id: string, status: string) {
    return this.at(time, "update public.tasks set status = $2 where id = $1", [id, status]);
  }
  async report(boards: string[], from: string, to: string): Promise<ReportData> {
    const ids = await Promise.all(boards.map((b) => this.board(b)));
    return (await this.db.query("select public.report_data($1, $2, $3) as r", [ids, from, to])).rows[0].r;
  }
  async fails(sql: string, values: unknown[] = []): Promise<string> {
    await this.db.query("savepoint attempt");
    try {
      await this.db.query(sql, values);
    } catch (error) {
      await this.db.query("rollback to attempt");
      return (error as Error).message;
    }
    throw new Error(`Expected this to fail: ${sql}`);
  }
}

export const KONU = ["Konu Pulse", "Konu GIS", "KONU V2", "Konu AI", "Konu Voice", "Konu HUB"];
