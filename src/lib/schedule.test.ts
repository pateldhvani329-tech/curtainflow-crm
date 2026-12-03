import { describe, expect, it } from "vitest";
import { groupByDate, iso, shiftAnchor, visibleDays } from "./schedule";

describe("schedule calendar", () => {
  it("month view starts on a Monday and covers whole weeks", () => {
    const days = visibleDays("month", new Date(2026, 10, 15)); // November 2026
    expect(iso(days[0]!)).toBe("2026-10-26");
    expect(iso(days[days.length - 1]!)).toBe("2026-12-06");
    expect(days.length % 7).toBe(0);
  });

  it("week view is Monday to Sunday", () => {
    const days = visibleDays("week", new Date(2026, 10, 22)); // Sunday
    expect(iso(days[0]!)).toBe("2026-11-16");
    expect(iso(days[6]!)).toBe("2026-11-22");
  });

  it("moving forward a month from the 31st lands in the next month", () => {
    expect(iso(shiftAnchor("month", new Date(2026, 0, 31), 1)).slice(0, 7)).toBe("2026-02");
  });

  it("groups events by their date", () => {
    const g = groupByDate([
      { id: "a", kind: "task", date: "2026-11-22", title: "A", link: { to: "/tasks" } },
      { id: "b", kind: "measurement", date: "2026-11-22", title: "B", link: { to: "/measurements" } },
    ]);
    expect(g.get("2026-11-22")?.length).toBe(2);
  });

  it("shifts week anchor backward by 7 days", () => {
    expect(iso(shiftAnchor("week", new Date(2026, 10, 22), -1))).toBe("2026-11-15");
  });

  it("groups events spanning multiple different dates accurately", () => {
    const g = groupByDate([
      { id: "e1", kind: "task", date: "2026-11-10", title: "Task 1", link: { to: "/tasks" } },
      { id: "e2", kind: "installation", date: "2026-11-12", title: "Install 1", link: { to: "/installations" } },
    ]);
    expect(g.get("2026-11-10")?.length).toBe(1);
    expect(g.get("2026-11-12")?.length).toBe(1);
    expect(g.get("2026-11-11")).toBeUndefined();
  });
});
