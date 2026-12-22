import Link from "next/link";

export type AttendanceView = "students" | "staff" | "holidays";

/** Students, Staff or Holidays — School Admin only, since only they mark staff attendance and manage holidays. */
export default function AttendanceViewToggle({ view, date }: { view: AttendanceView; date: string }) {
  const tabs: { key: AttendanceView; label: string; href: string }[] = [
    { key: "students", label: "Students", href: `/app/attendance?date=${date}` },
    { key: "staff", label: "Staff", href: `/app/attendance?view=staff&date=${date}` },
    { key: "holidays", label: "Holidays", href: "/app/attendance?view=holidays" },
  ];
  return (
    <nav aria-label="Attendance" style={{ display: "flex", background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: 3 }}>
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={view === t.key ? "page" : undefined}
          style={{ textAlign: "center", padding: "6px 14px", borderRadius: 6, fontSize: 12.5, fontWeight: 700, textDecoration: "none", background: view === t.key ? "var(--marigold)" : "transparent", color: view === t.key ? "#fff" : "var(--faint)" }}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
