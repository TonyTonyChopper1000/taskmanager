import { notFound } from "next/navigation";
import { KONU_BOARD_NAMES } from "@/lib/types";

/** Checked here, before the page starts streaming, so unknown boards return a real 404. */
export default async function KonuBoardLayout({ children, params }: LayoutProps<"/konu/[board]">) {
  if (!Object.hasOwn(KONU_BOARD_NAMES, (await params).board)) notFound();
  return children;
}
