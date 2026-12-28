import { z } from "zod";
import { handle, json, readBody } from "@/lib/server/http";
import { ensurePerson } from "@/lib/server/queries";

const body = z.object({ name: z.string().trim().min(1, "Enter a name.").max(80, "Keep the name under 80 characters.") });

export const POST = (request: Request) => handle(async () => json(await ensurePerson((await readBody(request, body)).name)));
