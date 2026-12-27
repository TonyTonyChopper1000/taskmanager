import type { NextRequest } from "next/server";
import { isCalendarDate } from "@/lib/dates";
import { handle, parseId } from "@/lib/server/http";
import { getReportData, UserError } from "@/lib/server/queries";
import { buildReport } from "@/lib/server/report";
import { renderReport } from "@/lib/server/report-pdf";

export const maxDuration = 60;

export const GET = (request: NextRequest) =>
  handle(async () => {
    const params = request.nextUrl.searchParams;
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    if (!isCalendarDate(from) || !isCalendarDate(to)) throw new UserError("Choose a start and an end date.");
    const boardIds = [...new Set((params.get("boards") ?? "").split(",").filter(Boolean).map(parseId))];

    const report = buildReport(await getReportData(boardIds, from, to), from, to);
    const origin = process.env.APP_URL?.replace(/\/$/, "") || request.nextUrl.origin;
    const pdf = await renderReport(report, origin);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${report.fileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
