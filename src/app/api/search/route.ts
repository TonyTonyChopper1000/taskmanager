import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/server/http";
import { searchTasks } from "@/lib/server/queries";

export const GET = (request: NextRequest) =>
  handle(async () => {
    const query = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 200);
    return json(query ? await searchTasks(query) : []);
  });
