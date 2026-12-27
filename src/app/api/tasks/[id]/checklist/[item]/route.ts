import { z } from "zod";
import { handle, json, parseId, readBody } from "@/lib/server/http";
import { deleteChecklistItem, patchChecklistItem } from "@/lib/server/queries";

const body = z
  .strictObject({
    body: z.string().trim().min(1, "Enter a checklist item.").max(500, "Keep the item under 500 characters."),
    done: z.boolean(),
  })
  .partial();

type Context = RouteContext<"/api/tasks/[id]/checklist/[item]">;

export const PATCH = (request: Request, ctx: Context) =>
  handle(async () => {
    const { id, item } = await ctx.params;
    await patchChecklistItem(parseId(id), parseId(item), await readBody(request, body));
    return json({ ok: true });
  });

export const DELETE = (request: Request, ctx: Context) =>
  handle(async () => {
    const { id, item } = await ctx.params;
    await readBody(request, z.object({}));
    await deleteChecklistItem(parseId(id), parseId(item));
    return json({ ok: true });
  });
