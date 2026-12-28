import { z } from "zod";
import { handle, json, parseId, readBody, uuid } from "@/lib/server/http";
import { addComment } from "@/lib/server/queries";

const body = z.object({
  id: uuid,
  authorId: uuid,
  body: z.string().trim().min(1, "Write a comment first.").max(5000, "Keep the comment under 5,000 characters."),
});

export const POST = (request: Request, ctx: RouteContext<"/api/tasks/[id]/comments">) =>
  handle(async () => {
    const taskId = parseId((await ctx.params).id);
    await addComment({ taskId, ...(await readBody(request, body)) });
    return json({ ok: true }, 201);
  });
