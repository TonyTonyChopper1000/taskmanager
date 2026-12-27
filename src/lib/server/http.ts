import "server-only";
import { z } from "zod";
import { NotConfiguredError } from "./db";
import { UserError } from "./queries";

const NO_STORE = { "Cache-Control": "private, no-store" };

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

/** Runs a handler and turns failures into messages a person can act on. */
export async function handle(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof UserError) return json({ error: error.message }, error.status);
    if (error instanceof z.ZodError) return json({ error: error.issues[0]?.message ?? "Check the details and try again." }, 400);
    if (error instanceof NotConfiguredError) return json({ error: "The database isn’t connected yet." }, 503);
    console.error(error);
    return json({ error: "The server couldn’t complete that. Try again." }, 500);
  }
}

/** Requiring JSON means other websites cannot submit forms to these routes. */
export async function readBody<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new UserError("Send JSON.", 415);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new UserError("Send valid JSON.");
  }
  return schema.parse(body);
}

export const uuid = z.uuid("That link isn’t valid.");

export function parseId(value: string): string {
  const result = uuid.safeParse(value);
  if (!result.success) throw new UserError("Not found.", 404);
  return result.data;
}
