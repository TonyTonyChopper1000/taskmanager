import { readFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import type { NextItem, Report, ReportEntry, ReportItem, ReportLink, ReportRow } from "./report";

const INK = "#162033";
const SLATE = "#475569";
const LINE = "#D5DDE9";
const MIST = "#F6F8FC";
const ROSE = "#BE123C";

const MARGIN = 48;
const PAGE = { width: 595.28, height: 841.89 };
const WIDTH = PAGE.width - MARGIN * 2;
const BOTTOM = PAGE.height - 64;
const TYPE_COLUMN = 82;

const FONT_FILES = {
  regular: "Geist-Regular.ttf",
  medium: "Geist-Medium.ttf",
  semibold: "Geist-SemiBold.ttf",
  // Used for whole strings containing letters Geist lacks, such as Devanagari.
  "regular-wide": "NotoSansDevanagari-Regular.ttf",
  "medium-wide": "NotoSansDevanagari-SemiBold.ttf",
  "semibold-wide": "NotoSansDevanagari-SemiBold.ttf",
} as const;
type Weight = "regular" | "medium" | "semibold";

let fontCache: Promise<Record<string, Buffer>> | undefined;
function loadFonts() {
  fontCache ??= Promise.all(
    Object.entries(FONT_FILES).map(async ([name, file]) => [name, await readFile(path.join(process.cwd(), "assets/fonts", file))] as const),
  ).then(Object.fromEntries);
  fontCache.catch(() => (fontCache = undefined));
  return fontCache;
}

/** Emoji and control characters have no glyphs in print fonts. */
function clean(text: string) {
  return (
    text
      .replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F]/gu, "")
      .replace(/[\p{Cc} \u2028\u2029]+/gu, " ")
      .trim() || "Untitled"
  );
}

export async function renderReport(report: Report, origin: string): Promise<Buffer> {
  const fonts = await loadFonts();
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: MARGIN, bottom: 0, left: MARGIN, right: MARGIN },
    bufferPages: true,
    font: fonts.regular as unknown as string,
    lang: "en",
    info: { Title: report.title, Creator: "Projects" },
  });
  for (const [name, data] of Object.entries(fonts)) doc.registerFont(name, data);

  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const setFont = (weight: Weight, size: number, text: string) => {
    doc.font(weight).fontSize(size);
    const face = (doc as unknown as { _font: { font: { hasGlyphForCodePoint(c: number): boolean } } })._font.font;
    if ([...text].some((ch) => !face.hasGlyphForCodePoint(ch.codePointAt(0)!))) doc.font(`${weight}-wide`);
  };

  type Style = {
    weight?: Weight;
    size?: number;
    color?: string;
    width?: number;
    link?: string;
    underline?: boolean;
    gap?: number;
    align?: "left" | "right";
  };
  const measure = (raw: string, { weight = "regular", size = 10, width = WIDTH, gap = 2.5 }: Style = {}) => {
    const text = clean(raw);
    setFont(weight, size, text);
    return doc.heightOfString(text, { width, lineGap: gap });
  };
  /** Draws text at an exact position and returns its height. Never triggers automatic page breaks. */
  const write = (raw: string, x: number, y: number, style: Style = {}) => {
    const { weight = "regular", size = 10, color = INK, width = WIDTH, gap = 2.5, link, align = "left" } = style;
    const text = clean(raw);
    const height = measure(raw, style);
    setFont(weight, size, text);
    doc
      .fillColor(color)
      .text(text, x, y, { width, lineGap: gap, align, link: link?.startsWith("/") ? origin + link : link, underline: Boolean(link) });
    return height;
  };

  let y = MARGIN;
  /** Starts a new page when `needed` points don't fit. Returns true if it did. */
  const ensure = (needed: number) => {
    if (y + needed <= BOTTOM) return false;
    doc.addPage();
    y = MARGIN;
    return true;
  };
  const sectionHeading = (text: string, firstEntry: number) => {
    ensure(24 + 26 + firstEntry);
    if (y > MARGIN) y += 24;
    y += write(text, MARGIN, y, { weight: "semibold", size: 14 }) + 8;
  };

  // ---- Heading
  y += write(report.title, MARGIN, y, { weight: "semibold", size: 26, color: report.accent }) + 8;
  for (const [label, value] of report.meta) {
    write(label, MARGIN, y, { color: SLATE, size: 9.5 });
    y += write(value, MARGIN + 70, y, { size: 9.5, width: WIDTH - 70 }) + 2;
  }
  y += 16;

  // ---- Summary
  if (report.emptyMessage) {
    y += write(report.emptyMessage, MARGIN, y, { weight: "medium", size: 13, gap: 4 }) + 8;
  } else {
    y += write(report.overview, MARGIN, y, { weight: "medium", size: 13, gap: 4 }) + 10;
    for (const h of report.highlights) {
      const heading = `${h.title} (${h.board})`;
      const height = measure(heading, { weight: "semibold", size: 10.5 }) + (h.outcome ? measure(h.outcome) + 1 : 0);
      ensure(height);
      y += write(heading, MARGIN, y, { weight: "semibold", size: 10.5, link: h.path });
      if (h.outcome) y += 1 + write(h.outcome, MARGIN, y + 1, { color: SLATE });
      y += 8;
    }
    if (report.moreFeatures > 0) {
      ensure(16);
      y += write(`${report.moreFeatures} more ${report.moreFeatures === 1 ? "feature is" : "features are"} listed day by day below.`, MARGIN, y, {
        color: SLATE,
      });
      y += 6;
    }
  }
  const outlookHeight = measure(report.outlook, { size: 10.5, gap: 3 });
  ensure(outlookHeight + 6);
  y += 2 + write(report.outlook, MARGIN, y + 2, { size: 10.5, gap: 3 }) + 2;
  if (report.historyNote) {
    const height = measure(report.historyNote, { width: WIDTH - 24 }) + 18;
    ensure(height + 8);
    y += 8;
    doc.roundedRect(MARGIN, y, WIDTH, height, 6).fill(MIST);
    write(report.historyNote, MARGIN + 12, y + 10, { width: WIDTH - 24 });
    y += height;
  }

  // ---- Table
  const columns: [keyof ReportRow, string, number][] = [
    ["feature", "Features", 66],
    ["improvement", "Improvements", 82],
    ["bug_fix", "Bug fixes", 64],
    ["other", "Other", 54],
    ["total", "Total", 54],
  ];
  const nameWidth = WIDTH - columns.reduce((n, c) => n + c[2], 0);
  const ROW = 21;
  const tableRow = (cells: (key: keyof ReportRow) => string, style: Style, fill?: string) => {
    if (fill) doc.rect(MARGIN, y, WIDTH, ROW).fill(fill);
    write(cells("name"), MARGIN + 8, y + 5, { size: 9.5, ...style, width: nameWidth - 8 });
    let x = MARGIN + nameWidth;
    for (const [key, , width] of columns) {
      write(cells(key), x, y + 5, { size: 9.5, ...style, width: width - 8, align: "right" });
      x += width;
    }
    y += ROW;
    doc
      .moveTo(MARGIN, y)
      .lineTo(MARGIN + WIDTH, y)
      .lineWidth(0.5)
      .strokeColor(LINE)
      .stroke();
  };
  const tableHeader = () =>
    tableRow((key) => (key === "name" ? "Board" : columns.find((c) => c[0] === key)![1]), { weight: "medium", color: SLATE }, MIST);
  sectionHeading("Completed work by board", ROW * 2);
  tableHeader();
  for (const row of report.rows) {
    if (ensure(ROW)) tableHeader();
    tableRow((key) => String(row[key]), {});
  }
  if (ensure(ROW)) tableHeader();
  tableRow((key) => String(report.totals[key]), { weight: "semibold" });

  // ---- Daily breakdown
  const titleWidth = WIDTH - TYPE_COLUMN;
  const itemHeight = (i: ReportItem) =>
    measure(i.title, { weight: "medium", width: titleWidth }) + (i.outcome ? measure(i.outcome, { width: titleWidth }) + 1 : 0);
  if (report.days.length > 0) {
    sectionHeading("What was finished, day by day", 22 + 20 + itemHeight(report.days[0].boards[0].items[0]));
    report.days.forEach((day, dayIndex) => {
      const dayHeading = (continued: boolean) => {
        doc.roundedRect(MARGIN, y, WIDTH, 22, 4).fill(MIST);
        write(continued ? `${day.heading} (continued)` : day.heading, MARGIN + 8, y + 5, { weight: "semibold", width: WIDTH - 100 });
        write(`${day.count} completed`, MARGIN + WIDTH - 98, y + 5, { size: 9.5, color: SLATE, width: 90, align: "right" });
        y += 30;
      };
      const boardHeading = ({ name, repository }: (typeof day.boards)[number], continued: boolean) => {
        if (repository) {
          write(`Repository: ${repository.label}`, MARGIN + WIDTH / 2, y, {
            size: 9,
            color: SLATE,
            width: WIDTH / 2,
            align: "right",
            link: repository.url,
          });
        }
        y += write(continued ? `${name} (continued)` : name, MARGIN, y, { width: WIDTH / 2, weight: "semibold", color: report.accent }) + 5;
      };
      if (dayIndex > 0) y += 8;
      ensure(30 + 20 + itemHeight(day.boards[0].items[0]));
      dayHeading(false);
      for (const board of day.boards) {
        if (ensure(20 + itemHeight(board.items[0]))) dayHeading(true);
        boardHeading(board, false);
        board.items.forEach((entry) => {
          if (ensure(itemHeight(entry))) {
            dayHeading(true);
            boardHeading(board, true);
          }
          write(entry.type, MARGIN, y, { color: SLATE, size: 9.5, width: TYPE_COLUMN - 8 });
          y += write(entry.title, MARGIN + TYPE_COLUMN, y, { weight: "medium", width: titleWidth, link: entry.path });
          if (entry.outcome) y += 1 + write(entry.outcome, MARGIN + TYPE_COLUMN, y + 1, { color: SLATE, width: titleWidth });
          y += 9;
        });
        y += 3;
      }
    });
  }

  // ---- Movement that isn't completed work
  const plainList = (heading: string, intro: string, entries: ReportEntry[]) => {
    if (entries.length === 0) return;
    const height = (e: ReportEntry) => measure(e.title, { weight: "medium" }) + 1 + measure(e.detail, { size: 9.5 });
    sectionHeading(heading, measure(intro) + 8 + height(entries[0]));
    y += write(intro, MARGIN, y, { color: SLATE }) + 8;
    for (const e of entries) {
      if (ensure(height(e))) y += write(`${heading} (continued)`, MARGIN, y, { weight: "semibold" }) + 6;
      y += write(e.title, MARGIN, y, { weight: "medium", link: e.path });
      y += 1 + write(e.detail, MARGIN, y + 1, { color: SLATE, size: 9.5 }) + 8;
    }
  };
  plainList("Started in this period", "Work that began and was still under way at the end of the period.", report.started);
  plainList("Reopened", "Finished earlier, then opened again. Not counted as completed.", report.reopened);

  // ---- What's next
  const nextHeight = (e: NextItem) =>
    measure(e.title, { weight: "medium" }) + (e.note ? measure(e.note) + 1 : 0) + 2 + measure(e.detail, { size: 9 });
  const firstNext = report.next.groups[0]?.items[0];
  sectionHeading("What’s next", 40 + (firstNext ? nextHeight(firstNext) : 0));
  y += write(`Open work as of ${report.next.asOf}, most important first.`, MARGIN, y, { color: SLATE }) + 8;
  if (!firstNext) y += write("No open tasks.", MARGIN, y);
  for (const group of report.next.groups) {
    ensure(24 + nextHeight(group.items[0]));
    const heading = (text: string) => {
      doc.roundedRect(MARGIN, y, WIDTH, 22, 4).fill(MIST);
      write(text, MARGIN + 8, y + 5, { weight: "semibold", width: WIDTH - 16 });
      y += 30;
    };
    heading(group.heading);
    for (const e of group.items) {
      if (ensure(nextHeight(e))) heading(`${group.heading} (continued)`);
      y += write(e.title, MARGIN, y, { weight: "medium", link: e.path });
      if (e.note) y += 1 + write(e.note, MARGIN, y + 1, { color: SLATE });
      y += 2 + write(e.detail, MARGIN, y + 2, { size: 9, color: e.overdue ? ROSE : SLATE }) + 10;
    }
    if (group.more > 0) {
      ensure(16);
      y += write(`${group.more} more ${group.more === 1 ? "task is" : "tasks are"} waiting on the boards.`, MARGIN, y, { color: SLATE }) + 8;
    }
  }

  plainList("Completed, date unknown", "Marked completed but with no recorded completion date, so not in any total.", report.undated);

  // ---- Where the work lives
  if (report.links.length > 0) {
    const linkHeight = (l: ReportLink) => measure(l.url, { size: 9.5, width: WIDTH - 180 }) + 3;
    const blockHeight = (b: Report["links"][number]) => b.links.reduce((n, l) => n + linkHeight(l), 0) + 5;
    sectionHeading("Where the work lives", blockHeight(report.links[0]));
    for (const b of report.links) {
      ensure(blockHeight(b));
      write(b.board, MARGIN, y, { weight: "medium", width: 100 });
      for (const l of b.links) {
        write(l.kind, MARGIN + 104, y, { size: 9.5, color: SLATE, width: 72 });
        y += write(l.url, MARGIN + 180, y, { size: 9.5, width: WIDTH - 180, link: l.url }) + 3;
      }
      y += 5;
    }
  }

  // ---- Page footers
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    const footer = PAGE.height - 38;
    write(`${report.title}, ${report.meta[0][1]}`, MARGIN, footer, { size: 8.5, color: SLATE, width: WIDTH - 90 });
    write(`Page ${i + 1} of ${count}`, MARGIN + WIDTH - 90, footer, { size: 8.5, color: SLATE, width: 90, align: "right" });
  }
  doc.end();
  return finished;
}
