import { describe, expect, it } from "vitest";
import { newTask, placeTask, resolveBefore, stepBefore } from "@/lib/board-ops";
import type { Status } from "@/lib/types";

const make = (id: string, status: Status) => newTask(id, "b", id, status);
const tasks = [make("a", "not_started"), make("b", "not_started"), make("c", "not_started"), make("x", "in_progress"), make("y", "in_progress")];
const column = (list: typeof tasks, s: Status) =>
  list
    .filter((t) => t.status === s)
    .map((t) => t.id)
    .join("");

describe("placing cards", () => {
  it("moves between columns, before a card or to the end", () => {
    expect(column(placeTask(tasks, "a", "in_progress", "y"), "in_progress")).toBe("xay");
    expect(column(placeTask(tasks, "a", "in_progress", null), "in_progress")).toBe("xya");
  });
  it("falls back to the end when the neighbour has left the column", () => {
    expect(column(placeTask(tasks, "a", "in_progress", "c"), "in_progress")).toBe("xya");
  });
  it("keeps hidden cards in place when a filter is on", () => {
    // `b` is hidden. Dropping `x` last among the visible a, c puts it after c.
    expect(resolveBefore(tasks, "x", "not_started", ["a", "c", "x"])).toBe(null);
    // Dropping after `a` when nothing visible follows keeps it directly after `a`.
    expect(resolveBefore(tasks, "x", "not_started", ["a", "x"])).toBe("b");
  });
  it("steps one place among visible cards", () => {
    expect(column(placeTask(tasks, "c", "not_started", stepBefore(tasks, "c", ["a", "b", "c"], -1)!), "not_started")).toBe("acb");
    expect(column(placeTask(tasks, "a", "not_started", stepBefore(tasks, "a", ["a", "b", "c"], 1)!), "not_started")).toBe("bac");
    expect(stepBefore(tasks, "a", ["a", "b", "c"], -1)).toBeUndefined();
    expect(stepBefore(tasks, "c", ["a", "b", "c"], 1)).toBeUndefined();
  });
});
