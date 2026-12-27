import { notFound } from "next/navigation";
import { SetupNotice } from "@/components/setup-notice";
import { isConfigured } from "@/lib/server/db";
import { getBoard } from "@/lib/server/queries";
import { BoardScreen } from "./board-screen";

export async function BoardPage({ module, slug }: { module: string; slug: string }) {
  if (!isConfigured()) return <SetupNotice />;
  const data = await getBoard(module, slug);
  if (!data) notFound();
  return <BoardScreen key={data.board.id} initial={data} />;
}
