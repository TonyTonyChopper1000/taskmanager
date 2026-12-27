import { handle, json } from "@/lib/server/http";
import { getHome } from "@/lib/server/queries";

export const dynamic = "force-dynamic";

export const GET = () => handle(async () => json(await getHome()));
