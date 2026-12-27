import { BoardPage } from "@/components/board/board-page";

export const dynamic = "force-dynamic";
export const metadata = { title: "Landplan" };

export default function Page() {
  return <BoardPage module="landplan" slug="landplan" />;
}
