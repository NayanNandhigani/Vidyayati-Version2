// What still uses a subject, in words a School Admin can act on. Used by
// deleteSubject so the "in use" error names the exact classes, exams and
// counts that block the delete, and where in the app to remove each one.

export type SubjectUsageClass = { grade: string; section: string; yearLabel: string; isCurrentYear: boolean };

export type SubjectUsage = {
  classLinks: SubjectUsageClass[];
  timetableByClass: { className: string; count: number }[];
  exams: { examName: string; className: string }[];
  homeworkByClass: { className: string; count: number }[];
};

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function className(c: { grade: string; section: string }) {
  return `${c.grade}-${c.section}`;
}

export function subjectInUseMessage(subjectName: string, usage: SubjectUsage): string | null {
  const parts: string[] = [];

  if (usage.classLinks.length > 0) {
    const current = usage.classLinks.filter((c) => c.isCurrentYear).map((c) => `Class ${className(c)}`);
    const past = usage.classLinks.filter((c) => !c.isCurrentYear).map((c) => `Class ${className(c)} (${c.yearLabel})`);
    if (current.length > 0) parts.push(`it's ticked for ${current.join(", ")} — untick under "Manage classes & teachers"`);
    if (past.length > 0) parts.push(`it's assigned to ${past.join(", ")} from another academic year`);
  }

  if (usage.timetableByClass.length > 0) {
    const list = usage.timetableByClass.map((t) => `${plural(t.count, "period", "periods")} in Class ${t.className}`).join(", ");
    parts.push(`Timetable has ${list}`);
  }

  if (usage.exams.length > 0) {
    const list = usage.exams.map((e) => `${e.examName} (Class ${e.className})`).join(", ");
    parts.push(`Exams include it: ${list}`);
  }

  if (usage.homeworkByClass.length > 0) {
    const list = usage.homeworkByClass.map((h) => `${plural(h.count, "homework", "homework")} in Class ${h.className}`).join(", ");
    parts.push(`Homework has ${list}`);
  }

  if (parts.length === 0) return null;
  return `${subjectName} can't be deleted yet: ${parts.join("; ")}. Remove these first, then delete.`;
}

/** Counts rows per class name, keeping the order classes first appear in. */
export function countByClass(rows: { class: { grade: string; section: string } }[]): { className: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const name = className(r.class);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => ({ className: name, count }));
}
