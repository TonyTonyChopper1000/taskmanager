import { z } from "zod";
import { handle, json, readBody, uuid } from "@/lib/server/http";
import { createTask } from "@/lib/server/queries";
import { STATUSES } from "@/lib/types";

const body = z.object({
  id: uuid,
  boardId: uuid,
  title: z.string().trim().min(1, "Enter a title.").max(300, "Keep the title under 300 characters."),
  status: z.enum(STATUSES).default("not_started"),
  creatorId: uuid.nullable().default(null),
});

export const POST = (request: Request) =>
  handle(async () => {
    const input = await readBody(request, body);
    await createTask(input);
    return json({ id: input.id }, 201);
  });
