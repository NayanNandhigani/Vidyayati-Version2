"use client";

import { useState } from "react";
import { DAY_LOOK, default as HolidayCalendarCard } from "./HolidayCalendarCard";
import HolidayForm, { blankHoliday, type YearOption } from "./HolidayForm";
import { SPECIAL_WORKING_DAY, WEEKDAY_NAMES, appliesToText, dateRangeText, kindOf, type ClassRef, type HolidayEntry, type HolidayInput, type SchoolCalendar } from "@/lib/holidays";

const COLUMNS = "1.7fr 1.2fr 1.3fr 1.1fr 0.5fr";
type Show = "upcoming" | "past" | "year";

type Editing = { input: HolidayInput; cancelled: boolean } | null;

/** The calendar's three buttons and the popup they open; used by the Holidays tab and Settings → Academic Calendar. */
export function useHolidayEditor({ classes, years, today, onSelect }: { classes: ClassRef[]; years: YearOption[]; today: string; onSelect: (date: string) => void }) {
  const [editing, setEditing] = useState<Editing>(null);
  const open = (x: Partial<HolidayInput> = {}) => setEditing({ input: blankHoliday(years, today, x), cancelled: false });
  return {
    openAdd: () => open(),
    onAdd: (date: string) => open({ from: date, to: date }),
    onEdit: ({ cancelled, ...input }: HolidayEntry) => setEditing({ input, cancelled }),
    onMakeWorking: (date: string) => open({ name: `Special Working ${WEEKDAY_NAMES[new Date(`${date}T00:00:00.000Z`).getUTCDay()]}`, type: SPECIAL_WORKING_DAY, from: date, to: date, nonWorkingDay: false }),
    popup: editing && (
      <HolidayForm
        initial={editing.input}
        cancelled={editing.cancelled}
        classes={classes}
        years={years}
        onClose={() => setEditing(null)}
        onSaved={(date) => {
          setEditing(null);
          onSelect(date);
        }}
      />
    ),
  };
}

export default function HolidaysView({ calendar, classes, years, today, toggle }: { calendar: SchoolCalendar; classes: ClassRef[]; years: YearOption[]; today: string; toggle: React.ReactNode }) {
  const [selected, setSelected] = useState(today);
  const [show, setShow] = useState<Show>("upcoming");
  const editor = useHolidayEditor({ classes, years, today, onSelect: setSelected });

  const year = years.find((y) => y.startDate <= today && today <= y.endDate) ?? years.find((y) => y.isCurrent) ?? null;
  const rows = calendar.holidays.filter((h) => (show === "upcoming" ? h.to >= today : show === "past" ? h.to < today : !year || (h.from <= year.endDate && h.to >= year.startDate)));
  if (show === "past") rows.reverse();

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        {toggle}
        <button type="button" onClick={editor.openAdd} style={{ fontFamily: "inherit", background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
          + Add Holiday
        </button>
      </div>
      <div className="m-1col" style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "grid", gridTemplateColumns: "minmax(0, 1.7fr) minmax(330px, 1fr)", gap: 16, alignItems: "start", alignContent: "start" }}>
        <section className="card" style={{ overflow: "hidden" }}>
          <div className="m-wrap" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "13px 18px", borderBottom: "1px solid var(--line)" }}>
            <div className="disp" style={{ fontSize: 19 }}>
              Holidays{year ? ` ${year.label}` : ""}
            </div>
            <div className="field">
              <select className="in" aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as Show)} style={{ width: 140, fontWeight: 600 }}>
              <option value="upcoming">Upcoming</option>
              <option value="past">Past</option>
              <option value="year">Full year</option>
            </select>
            </div>
          </div>
          <div className="m-thead" style={{ display: "grid", gridTemplateColumns: COLUMNS, gap: 10, padding: "11px 18px", borderBottom: "1px solid var(--line)", fontSize: 11, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            <div>Holiday name</div>
            <div>Date</div>
            <div>Type</div>
            <div>Applies to</div>
            <div>Action</div>
          </div>
          {rows.length === 0 && (
            <div style={{ padding: 32, textAlign: "center", color: "var(--muted)", fontSize: 13.5 }}>
              {show === "upcoming" ? "No upcoming holidays. Use + Add Holiday to add one." : show === "past" ? "No past holidays." : "No holidays added for this year yet."}
            </div>
          )}
          {rows.map((h) => {
            const look = DAY_LOOK[kindOf(h)];
            return (
              <div key={h.id} className="m-row" style={{ display: "grid", gridTemplateColumns: COLUMNS, gap: 10, alignItems: "center", padding: "10px 18px", borderBottom: "1px solid var(--line)", fontSize: 13 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 9, fontWeight: 700, minWidth: 0 }}>
                  <span aria-hidden="true" style={{ width: 10, height: 10, flex: "none", borderRadius: "50%", background: h.cancelled ? "#fff" : look.dot, border: `1px solid ${h.cancelled || kindOf(h) === "off" ? "#7d879c" : look.dot}` }} />
                  <span style={{ overflowWrap: "anywhere", textDecoration: h.cancelled ? "line-through" : "none", color: h.cancelled ? "var(--muted)" : undefined }}>{h.name}</span>
                </div>
                <div>{dateRangeText(h.from, h.to)}</div>
                <div>{h.cancelled ? "Cancelled" : h.type}</div>
                <div>{appliesToText(h, classes)}</div>
                <div>
                  <button type="button" onClick={() => editor.onEdit(h)} aria-label={`Edit ${h.name}`} style={{ background: "none", border: "none", padding: "6px 0", fontFamily: "inherit", fontSize: 13, fontWeight: 700, color: "var(--marigold-deep)", cursor: "pointer" }}>
                    Edit
                  </button>
                </div>
              </div>
            );
          })}
        </section>
        <HolidayCalendarCard calendar={calendar} classes={classes} selected={selected} onSelect={setSelected} onAdd={editor.onAdd} onEdit={editor.onEdit} onMakeWorking={editor.onMakeWorking} />
      </div>
      {editor.popup}
    </>
  );
}
