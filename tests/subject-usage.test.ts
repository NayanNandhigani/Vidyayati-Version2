import { describe, expect, it } from "vitest";
import { countByClass, subjectInUseMessage } from "@/lib/subject-usage";

const empty = { classLinks: [], timetableByClass: [], exams: [], homeworkByClass: [] };

describe("subjectInUseMessage", () => {
  it("returns null when nothing uses the subject", () => {
    expect(subjectInUseMessage("Telugu", empty)).toBeNull();
  });

  it("names a class link with no teacher, and how to remove it", () => {
    const msg = subjectInUseMessage("Telugu", { ...empty, classLinks: [{ grade: "1", section: "A", yearLabel: "2026–27", isCurrentYear: true }] });
    expect(msg).toBe(`Telugu can't be deleted yet: it's ticked for Class 1-A — untick under "Manage classes & teachers". Remove these first, then delete.`);
  });

  it("names classes from another year, timetable, exams and homework", () => {
    const msg = subjectInUseMessage("Maths", {
      classLinks: [{ grade: "5", section: "B", yearLabel: "2025–26", isCurrentYear: false }],
      timetableByClass: [{ className: "1-A", count: 3 }],
      exams: [{ examName: "Mid-Term", className: "1-A" }],
      homeworkByClass: [{ className: "1-A", count: 1 }],
    })!;
    expect(msg).toContain("Class 5-B (2025–26) from another academic year");
    expect(msg).toContain("Timetable has 3 periods in Class 1-A");
    expect(msg).toContain("Exams include it: Mid-Term (Class 1-A)");
    expect(msg).toContain("Homework has 1 homework in Class 1-A");
  });
});

describe("countByClass", () => {
  it("groups rows by class", () => {
    const a = { class: { grade: "1", section: "A" } };
    const b = { class: { grade: "2", section: "B" } };
    expect(countByClass([a, b, a])).toEqual([{ className: "1-A", count: 2 }, { className: "2-B", count: 1 }]);
  });
});
