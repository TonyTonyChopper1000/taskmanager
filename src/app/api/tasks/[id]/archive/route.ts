import { z } from "zod";
import { handle, json, parseId, readBody } from "@/lib/server/http";
import { setArchived } from "@/lib/server/queries";

const body = z.object({ archived: z.boolean() });

export const POST = (request: Request, ctx: RouteContext<"/api/tasks/[id]/archive">) =>
  handle(async () => {
    const id = parseId((await ctx.params).id);
    await setArchived(id, (await readBody(request, body)).archived);
    return json({ ok: true });
  });
