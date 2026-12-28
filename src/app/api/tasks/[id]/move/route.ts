import { z } from "zod";
import { handle, json, parseId, readBody, uuid } from "@/lib/server/http";
import { moveTask } from "@/lib/server/queries";
import { STATUSES } from "@/lib/types";

const body = z.object({ status: z.enum(STATUSES), beforeId: uuid.nullable() });

export const POST = (request: Request, ctx: RouteContext<"/api/tasks/[id]/move">) =>
  handle(async () => {
    const id = parseId((await ctx.params).id);
    const { status, beforeId } = await readBody(request, body);
    await moveTask(id, status, beforeId);
    return json({ ok: true });
  });
