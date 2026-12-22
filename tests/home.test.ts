import { describe, it, expect } from "vitest";
import { nameList, parentFeeSummary, todayColumnIST, weekStartIST } from "@/lib/home";
import type { Due } from "@/lib/fee-dues";

const due = (d: Partial<Due>): Due => ({ key: "k", kind: "term", id: "i", label: "Tuition · Term 1", head: "Tuition", gross: 1000, discount: 0, net: 1000, paid: 0, outstanding: 1000, date: "2026-12-10", overdue: false, ...d });
const TODAY = "2026-12-22";

describe("parentFeeSummary", () => {
  it("adds up everything due now and names the oldest overdue date", () => {
    expect(parentFeeSummary([due({ overdue: true }), due({ kind: "added", label: "Exam fee", outstanding: 200.5 }), due({ date: "2027-01-10" })], TODAY)).toEqual({ value: "₹1,200.5", note: "Overdue since 10 December" });
  });
  it("shows the next fee when nothing is due", () => {
    expect(parentFeeSummary([due({ outstanding: 0 }), due({ date: "2027-01-10", outstanding: 9000 }), due({ date: "2027-04-10" })], TODAY)).toEqual({ value: "Nothing due", note: "Next is ₹9,000 on 10 January" });
  });
  it("covers due today, added fees only, all paid and no fees", () => {
    expect(parentFeeSummary([due({ date: TODAY })], TODAY).note).toBe("Due today");
    expect(parentFeeSummary([due({ kind: "added", label: "Exam fee" })], TODAY).note).toBe("Exam fee");
    expect(parentFeeSummary([due({ outstanding: 0 })], TODAY).note).toBe("All fees are paid");
    expect(parentFeeSummary([], TODAY).note).toBe("No fees yet");
  });
});

it("nameList shortens long lists", () => {
  expect(nameList([])).toBe("");
  expect(nameList(["4-B"])).toBe("4-B");
  expect(nameList(["4-B", "7-A", "9-C"])).toBe("4-B, 7-A and 9-C");
  expect(nameList(["1", "2", "3", "4", "5"])).toBe("1, 2, 3 and 2 more");
});

it("uses India's day, not the server's", () => {
  const mondayEarlyIST = new Date("2026-12-20T20:00:00Z"); // Monday 21 Dec, 1:30 am in India
  expect(todayColumnIST(mondayEarlyIST)).toBe("MON");
  expect(todayColumnIST(new Date("2026-12-20T10:00:00Z"))).toBeNull();
  expect(weekStartIST(mondayEarlyIST).toISOString()).toBe("2026-12-20T18:30:00.000Z");
});
