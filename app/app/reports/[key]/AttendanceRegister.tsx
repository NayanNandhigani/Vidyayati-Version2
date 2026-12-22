import type { MonthlyRegister, RegisterMark } from "@/lib/attendance-register";

const LOOK: Record<RegisterMark, { bg: string; fg: string }> = {
  P: { bg: "#dff1e5", fg: "#1f5f3a" },
  A: { bg: "var(--critical-tint)", fg: "var(--critical)" },
  "½": { bg: "#ffe3b5", fg: "#4a2c00" },
  HL: { bg: "#b83a30", fg: "#ffffff" },
  WO: { bg: "#f0f2f6", fg: "#56607a" },
  "–": { bg: "transparent", fg: "var(--faint)" },
};

export default function AttendanceRegister({ register }: { register: MonthlyRegister }) {
  const { summary, students, onlySundaysOff, halfDayWeight } = register;
  const tiles = [
    { label: "Total days", value: summary.total, color: "var(--ink)" },
    { label: onlySundaysOff ? "Sundays" : "Weekly offs", value: summary.weeklyOffs, color: "var(--muted)" },
    { label: "School holidays", value: summary.holidays, color: "var(--critical)" },
    { label: "Working days", value: summary.working, color: "var(--good)" },
  ];
  const cell = { padding: "7px 2px", textAlign: "center", borderBottom: "1px solid var(--line)" } as const;
  const nameCell = { ...cell, textAlign: "left", paddingLeft: 16, position: "sticky", left: 0, background: "var(--card)", overflowWrap: "anywhere" } as const;
  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="m-2col" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 13 }}>
        {tiles.map((t) => (
          <div key={t.label} className="card" style={{ padding: "13px 17px" }}>
            <div style={{ fontSize: 11.5, color: "var(--muted)", marginBottom: 5 }}>{t.label}</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: t.color }}>
              {t.value}
            </div>
          </div>
        ))}
      </div>
      <div className="card" style={{ overflowX: "auto", flex: "none" }}>
        {students.length === 0 ? (
          <div style={{ padding: 32, textAlign: "center", color: "var(--muted)", fontSize: 13.5 }}>No students in this class.</div>
        ) : (
          <table style={{ width: "100%", minWidth: 1120, tableLayout: "fixed", borderCollapse: "separate", borderSpacing: 0, fontSize: 12 }}>
            <thead>
              <tr style={{ color: "var(--faint)", fontSize: 11.5 }}>
                <th scope="col" style={{ ...nameCell, width: 150 }}>Student</th>
                {summary.days.map((d) => (
                  <th key={d.date} scope="col" title={d.status.closed ? d.status.name : undefined} style={cell}>
                    {Number(d.date.slice(8))}
                  </th>
                ))}
                <th scope="col" style={{ ...cell, width: 54 }}>Present</th>
                <th scope="col" style={{ ...cell, width: 54 }}>Absent</th>
                <th scope="col" style={{ ...cell, width: 40 }}>Half</th>
                <th scope="col" style={{ ...cell, width: 68 }}>%</th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.id}>
                  <th scope="row" style={{ ...nameCell, fontWeight: 600 }}>{s.name}</th>
                  {s.cells.map((mark, i) => {
                    const d = summary.days[i]!;
                    return (
                      <td key={d.date} title={d.status.closed ? d.status.name : undefined} style={cell}>
                        <span style={{ display: "block", borderRadius: 5, padding: "4px 0", fontSize: 11, fontWeight: 700, background: LOOK[mark].bg, color: LOOK[mark].fg }}>{mark}</span>
                      </td>
                    );
                  })}
                  <td className="mono" style={cell}>{s.counts.PRESENT}</td>
                  <td className="mono" style={cell}>{s.counts.ABSENT}</td>
                  <td className="mono" style={cell}>{s.counts.HALF_DAY}</td>
                  <td className="mono" style={{ ...cell, fontWeight: 700 }}>{s.percent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px", fontSize: 12.5 }}>
        <span><b>P</b> Present</span>
        <span><b>A</b> Absent</span>
        <span><b>½</b> Half day (counts as {halfDayWeight})</span>
        <span style={{ color: "var(--critical)" }}><b>HL</b> Holiday, not counted</span>
        <span style={{ color: "var(--muted)" }}><b>WO</b> Weekly off, not counted</span>
        <span style={{ color: "var(--muted)" }}><b>–</b> Not marked, not counted</span>
      </div>
      <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Attendance % = present days ÷ working days marked × 100.</div>
    </div>
  );
}
