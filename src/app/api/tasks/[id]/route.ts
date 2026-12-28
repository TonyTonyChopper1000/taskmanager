import { z } from "zod";
import { isCalendarDate } from "@/lib/dates";
import { handle, json, parseId, readBody, uuid } from "@/lib/server/http";
import { getTask, patchTask, UserError } from "@/lib/server/queries";
import { PRIORITIES, WORK_TYPES } from "@/lib/types";

const body = z
  .strictObject({
    title: z.string().trim().min(1, "Enter a title.").max(300, "Keep the title under 300 characters."),
    description: z.string().max(10000, "Keep the description under 10,000 characters."),
    priority: z.enum(PRIORITIES),
    work_type: z.enum(WORK_TYPES),
    outcome: z.string().trim().max(1000, "Keep “What changed?” under 1,000 characters.").nullable(),
    assignee_id: uuid.nullable(),
    due_date: z.string().refine(isCalendarDate, "Choose a valid due date.").nullable(),
  })
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, "Nothing to save.");

export const GET = (_: Request, ctx: RouteContext<"/api/tasks/[id]">) =>
  handle(async () => {
    const detail = await getTask(parseId((await ctx.params).id));
    if (!detail) throw new UserError("Task not found.", 404);
    return json(detail);
  });

export const PATCH = (request: Request, ctx: RouteContext<"/api/tasks/[id]">) =>
  handle(async () => {
    const id = parseId((await ctx.params).id);
    await patchTask(id, await readBody(request, body));
    return json({ ok: true });
  });
