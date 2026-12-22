"use client";

import { useState } from "react";
import { WEEKLY_OFF, appliesToText, calendarDay, eachDate, longDate, monthRange, monthText, type ClassRef, type DayKind, type HolidayEntry, type SchoolCalendar } from "@/lib/holidays";

export const DAY_LOOK: Record<DayKind, { label: string; bg: string; fg: string; border: string; dot: string }> = {
  work: { label: "Working day", bg: "#dff1e5", fg: "#1f5f3a", border: "1px solid #b5dcc3", dot: "#2f7d4f" },
  holiday: { label: "Holiday", bg: "#b83a30", fg: "#ffffff", border: "1px solid #b83a30", dot: "#b83a30" },
  half: { label: "Half day", bg: "#ffc46b", fg: "#4a2c00", border: "1px solid #e39a2b", dot: "#f0a030" },
  off: { label: "Weekly off", bg: "#ffffff", fg: "#56607a", border: "1px dashed #aab3c5", dot: "#ffffff" },
  event: { label: "Special school event", bg: "#2f66a8", fg: "#ffffff", border: "1px solid #2f66a8", dot: "#2f66a8" },
};
const LEGEND: DayKind[] = ["work", "holiday", "half", "off", "event"];
const ARROW = { background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, width: 36, height: 36, fontSize: 17, lineHeight: 1, cursor: "pointer", color: "var(--ink)" } as const;

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const shiftDate = (date: string, by: number) => new Date(new Date(`${date}T00:00:00.000Z`).getTime() + by * 86_400_000).toISOString().slice(0, 10);

type Props = {
  calendar: SchoolCalendar;
  classes: ClassRef[];
  selected: string;
  onSelect: (date: string) => void;
  onAdd: (date: string) => void;
  onEdit: (h: HolidayEntry) => void;
  onMakeWorking: (date: string) => void;
};

/** The monthly calendar (Monday to Sunday) with the picked date's details below it. */
export default function HolidayCalendarCard({ calendar, classes, selected, onSelect, onAdd, onEdit, onMakeWorking }: Props) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  // Follow the picked date when it changes from outside (a holiday was just saved).
  const [lastSelected, setLastSelected] = useState(selected);
  if (selected !== lastSelected) {
    setLastSelected(selected);
    setMonth(selected.slice(0, 7));
  }

  const { from, to } = monthRange(month);
  const lead = (new Date(`${from}T00:00:00.000Z`).getUTCDay() + 6) % 7;
  const tail = (7 - new Date(`${to}T00:00:00.000Z`).getUTCDay()) % 7;
  const cells = eachDate(shiftDate(from, -lead), shiftDate(to, tail));

  const picked = calendarDay(calendar, selected);
  const detail = picked.entry
    ? { title: picked.entry.type === WEEKLY_OFF ? `Weekly off: ${picked.entry.name}` : picked.entry.name, sub: `${longDate(selected)}. ${DAY_LOOK[picked.kind].label}, ${appliesToText(picked.entry, classes)}`, button: "Edit", act: () => onEdit(picked.entry!) }
    : picked.kind === "off"
      ? { title: "Weekly off", sub: longDate(selected), button: "Make it a working day", act: () => onMakeWorking(selected) }
      : { title: "Working day", sub: longDate(selected), button: "+ Add holiday here", act: () => onAdd(selected) };

  return (
    <section className="card" aria-label="Holiday calendar" style={{ padding: "14px 16px 16px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} style={ARROW}>
          ‹
        </button>
        <div aria-live="polite" style={{ fontSize: 15, fontWeight: 700 }}>
          {monthText(month)}
        </div>
        <button type="button" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} style={ARROW}>
          ›
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 5, fontSize: 11.5, fontWeight: 600, color: "var(--muted)", textAlign: "center", marginBottom: 5 }}>
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 5 }}>
        {cells.map((date) => {
          const day = calendarDay(calendar, date);
          const look = DAY_LOOK[day.kind];
          return (
            <button
              key={date}
              type="button"
              onClick={() => onSelect(date)}
              aria-pressed={date === selected}
              aria-label={`${longDate(date)}, ${day.entry?.name ?? look.label}`}
              title={day.entry?.name ?? look.label}
              style={{ minHeight: 44, padding: 0, borderRadius: 8, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", background: look.bg, color: look.fg, border: look.border, opacity: date.startsWith(month) ? 1 : 0.55, boxShadow: date === selected ? "0 0 0 2px #fff, 0 0 0 4px var(--ink)" : "none" }}
            >
              {day.kind === "holiday" ? "🎉 " : ""}
              {Number(date.slice(8))}
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 14px", marginTop: 12, fontSize: 12 }}>
        {LEGEND.map((k) => (
          <span key={k} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span aria-hidden="true" style={{ width: 13, height: 13, borderRadius: 4, background: DAY_LOOK[k].bg, border: DAY_LOOK[k].border }} />
            {DAY_LOOK[k].label}
          </span>
        ))}
      </div>
      <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid var(--line)", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ minWidth: 0, flex: "1 1 180px" }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{detail.title}</div>
          <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{detail.sub}</div>
        </div>
        <button type="button" onClick={detail.act} style={{ fontFamily: "inherit", background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--ink)" }}>
          {detail.button}
        </button>
      </div>
    </section>
  );
}
