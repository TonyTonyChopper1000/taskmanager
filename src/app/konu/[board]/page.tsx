import type { Metadata } from "next";
import { BoardPage } from "@/components/board/board-page";
import { KONU_BOARD_NAMES } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/konu/[board]">): Promise<Metadata> {
  return { title: KONU_BOARD_NAMES[(await params).board] };
}

export default async function Page({ params }: PageProps<"/konu/[board]">) {
  return <BoardPage module="konu" slug={(await params).board} />;
}
