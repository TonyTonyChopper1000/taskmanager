import { z } from "zod";
import { parseHttpsUrl } from "@/lib/links";
import { handle, json, parseId, readBody } from "@/lib/server/http";
import { getBoardById, setBoardLinks, UserError } from "@/lib/server/queries";

const link = (name: string) =>
  z
    .string()
    .trim()
    .nullable()
    .transform((value, ctx) => {
      if (!value) return null;
      const url = parseHttpsUrl(value);
      if (!url) ctx.addIssue({ code: "custom", message: `${name} must be a full https:// address.` });
      return url;
    });
const body = z.object({ sourceUrl: link("Source URL"), repositoryUrl: link("Repository") });

export const GET = (_: Request, ctx: RouteContext<"/api/boards/[id]">) =>
  handle(async () => {
    const data = await getBoardById(parseId((await ctx.params).id));
    if (!data) throw new UserError("Board not found.", 404);
    return json(data);
  });

export const PATCH = (request: Request, ctx: RouteContext<"/api/boards/[id]">) =>
  handle(async () => {
    const id = parseId((await ctx.params).id);
    const { sourceUrl, repositoryUrl } = await readBody(request, body);
    return json(await setBoardLinks(id, { source_url: sourceUrl, repository_url: repositoryUrl }));
  });
