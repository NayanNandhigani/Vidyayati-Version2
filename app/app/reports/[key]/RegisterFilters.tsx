"use client";

import { useRouter } from "next/navigation";

export default function RegisterFilters({ classes, classId, months, month }: { classes: { id: string; label: string }[]; classId: string; months: { value: string; label: string }[]; month: string }) {
  const router = useRouter();
  const go = (next: { classId?: string; month?: string }) => router.push(`/app/reports/attendance?${new URLSearchParams({ classId: next.classId ?? classId, month: next.month ?? month })}`);
  const style = { width: "auto", background: "var(--card)", fontWeight: 600 } as const;
  return (
    <div className="field" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
      <select className="in" aria-label="Class" value={classId} onChange={(e) => go({ classId: e.target.value })} style={style}>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <select className="in" aria-label="Month" value={month} onChange={(e) => go({ month: e.target.value })} style={style}>
        {months.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
    </div>
  );
}
