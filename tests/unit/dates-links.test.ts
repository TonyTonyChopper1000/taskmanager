import { describe, expect, it } from "vitest";
import { formatRange, periodProblem, presetPeriod, todayIn } from "@/lib/dates";
import { linkLabel, parseHttpsUrl } from "@/lib/links";
import { brief } from "@/lib/server/report";

describe("dates", () => {
  it("uses the workspace calendar day, not UTC", () => {
    expect(todayIn("Asia/Kolkata", new Date("2026-12-26T18:29:59Z"))).toBe("2026-12-26");
    expect(todayIn("Asia/Kolkata", new Date("2026-12-26T18:30:00Z"))).toBe("2026-12-27");
  });
  it("builds inclusive presets", () => {
    expect(presetPeriod("last7", "2026-12-27")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(presetPeriod("last30", "2026-12-27")).toEqual({ from: "2026-11-28", to: "2026-12-27" });
    expect(presetPeriod("yesterday", "2027-01-01")).toEqual({ from: "2026-12-31", to: "2026-12-31" });
    expect(presetPeriod("sinceYesterday", "2026-12-27")).toEqual({ from: "2026-12-26", to: "2026-12-27" });
  });
  it("rejects reversed, future and incomplete ranges", () => {
    expect(periodProblem({ from: "2026-12-02", to: "2026-12-01" }, "2026-12-27")).toMatch(/on or before/);
    expect(periodProblem({ from: "2026-12-02", to: "2026-12-28" }, "2026-12-27")).toMatch(/future/);
    expect(periodProblem({ from: "", to: "2026-12-01" }, "2026-12-27")).toMatch(/Choose/);
    expect(periodProblem({ from: "2026-02-30", to: "2026-12-01" }, "2026-12-27")).toMatch(/Choose/);
    expect(periodProblem({ from: "2026-12-27", to: "2026-12-27" }, "2026-12-27")).toBeNull();
  });
  it("shows both years only when they differ", () => {
    expect(formatRange("2026-12-21", "2026-12-27")).toBe("21 Dec to 27 Dec 2026");
    expect(formatRange("2026-12-28", "2027-01-03")).toBe("28 Dec 2026 to 3 Jan 2027");
  });
});

describe("links", () => {
  it("accepts only plain https addresses", () => {
    expect(parseHttpsUrl(" https://github.com/acme/app ")).toBe("https://github.com/acme/app");
    for (const bad of ["http://a.com", "javascript:alert(1)", "github.com/a/b", "https://user:pw@a.com", "https://localhost", ""])
      expect(parseHttpsUrl(bad)).toBeNull();
  });
  it("shortens labels", () => {
    expect(linkLabel("https://github.com/acme/app.git", "repository")).toBe("acme/app");
    expect(linkLabel("https://www.example.com/x/y", "source")).toBe("example.com");
  });
});

describe("descriptions in reports", () => {
  it("keeps the first sentence and trims long ones at a word", () => {
    expect(brief("Let people save a plot. Then refactor the store.")).toBe("Let people save a plot.");
    expect(brief("  ")).toBeNull();
    expect(brief("word ".repeat(100))!.length).toBeLessThanOrEqual(181);
  });
});
