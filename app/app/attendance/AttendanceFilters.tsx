"use client";

import { useRouter } from "next/navigation";

type Props = {
  classes?: { id: string; grade: string; section: string }[]; // left out for staff attendance
  classId?: string;
  date: string;
};

export default function AttendanceFilters({ classes, classId, date }: Props) {
  const router = useRouter();

  function update(next: Partial<{ classId: string; date: string }>) {
    const params = new URLSearchParams({ ...(classes ? { classId: next.classId ?? classId ?? "" } : { view: "staff" }), date: next.date ?? date });
    router.push(`/app/attendance?${params.toString()}`);
  }

  // Any date can be picked, so a coming holiday shows its notice; marking a
  // future date is refused by the roster and the save action.
  return (
    <div className="field" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      {classes && (
        <select
          className="in"
          aria-label="Class"
          value={classId}
          onChange={(e) => update({ classId: e.target.value })}
          style={{ width: "auto", background: "var(--card)", fontWeight: 600 }}
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              Class {c.grade}-{c.section}
            </option>
          ))}
        </select>
      )}
      <input
        className="in mono"
        type="date"
        aria-label="Attendance date"
        value={date}
        onChange={(e) => e.target.value && update({ date: e.target.value })}
        style={{ width: "auto", background: "var(--card)", fontWeight: 600 }}
      />
    </div>
  );
}
