import { z } from "zod";
import { handle, json, parseId, readBody, uuid } from "@/lib/server/http";
import { addChecklistItem } from "@/lib/server/queries";

const body = z.object({
  id: uuid,
  body: z.string().trim().min(1, "Enter a checklist item.").max(500, "Keep the item under 500 characters."),
  position: z.number().int(),
});

export const POST = (request: Request, ctx: RouteContext<"/api/tasks/[id]/checklist">) =>
  handle(async () => {
    const taskId = parseId((await ctx.params).id);
    await addChecklistItem({ taskId, ...(await readBody(request, body)) });
    return json({ ok: true }, 201);
  });
