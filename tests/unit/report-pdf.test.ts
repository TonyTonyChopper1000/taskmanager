import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ReportData } from "@/lib/server/queries";
import { buildReport } from "@/lib/server/report";
import { renderReport } from "@/lib/server/report-pdf";

const NAMES = ["Konu Pulse", "Konu GIS", "KONU V2", "Konu AI", "Konu Voice", "Konu HUB"];
const boards: ReportData["boards"] = NAMES.map((name, i) => ({
  id: `b${i}`,
  name,
  module: "konu",
  slug: `s${i}`,
  source_url: null,
  repository_url: i === 1 ? "https://github.com/example/konu-gis" : null,
}));
const base: ReportData = {
  time_zone: "Asia/Kolkata",
  today: "2026-12-27",
  generated_at: "2026-12-27T10:00:00Z",
  history_started_at: "2026-01-01T00:00:00Z",
  history_start_date: "2026-01-01",
  history_missing: false,
  history_partial: false,
  boards,
  completed: [],
  added: 0,
  started: [],
  reopened: [],
  upcoming: [],
  undated: [],
};

const hasPdfTools = (() => {
  try {
    execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
function read(pdf: Buffer) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "report-")), "r.pdf");
  writeFileSync(file, pdf);
  if (process.env.KEEP_PDF) writeFileSync(process.env.KEEP_PDF, pdf);
  return execFileSync("pdftotext", ["-layout", file, "-"]).toString();
}

describe("PDF", () => {
  it.skipIf(!hasPdfTools)("prints every entry of a long report, with long titles and other scripts", async () => {
    const types = ["feature", "improvement", "bug_fix", "other"] as const;
    const completed: ReportData["completed"] = Array.from({ length: 80 }, (_, i) => {
      const day = `2026-12-${String(27 - Math.floor(i / 14)).padStart(2, "0")}`;
      return {
        task_id: `t${i}`,
        board_id: `b${i % 5}`,
        title: `Item#${i}# ${i % 9 === 0 ? "A very long title that keeps going so it has to wrap ".repeat(5) + "Unbroken".repeat(12) : i % 9 === 1 ? "नोट्स खोजें 🎉" : "Short"} end#${i}#`,
        work_type: types[i % 4],
        priority: "medium",
        outcome: i % 3 ? `Outcome ${i}. ${"People can do more. ".repeat(i % 11)}` : null,
        completed_at: `${day}T08:00:00Z`,
        local_date: day,
      };
    });
    const report = buildReport({ ...base, completed }, "2026-12-01", "2026-12-27");
    const text = read(await renderReport(report, "https://projects.example.com"));
    for (let i = 0; i < 80; i++) {
      expect(text).toContain(`Item#${i}#`);
      expect(text).toContain(`end#${i}#`);
    }
    const pages = text.split("\f").filter((p) => p.trim());
    expect(pages.length).toBeGreaterThan(4);
    pages.forEach((p, i) => expect(p).toContain(`Page ${i + 1} of ${pages.length}`));
    expect(text).toContain("(continued)");
    expect(text).not.toContain("undefined");
  });

  it.skipIf(!hasPdfTools)("is still a valid report when nothing finished", async () => {
    const report = buildReport(base, "2026-12-21", "2026-12-27");
    const text = read(await renderReport(report, "https://projects.example.com"));
    expect(report.fileName).toBe("KONU-Progress-2026-12-21-to-2026-12-27.pdf");
    expect(text).toContain("No completed work recorded for this period.");
    for (const name of NAMES) expect(text).toContain(name);
    expect(text).toContain("No open tasks.");
  });
});
