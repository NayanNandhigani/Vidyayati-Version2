"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FormError, SuccessBanner } from "@/components/form/FormMessages";
import { friendlyError } from "@/lib/friendly-error";
import { WEEKDAY_NAMES, weeklyOffsFromOptions, weeklyOptionsFrom, type ClassRef, type ReviewRow, type SchoolCalendar, type WeeklyOptions } from "@/lib/holidays";
import HolidayCalendarCard from "../attendance/HolidayCalendarCard";
import { useHolidayEditor } from "../attendance/HolidaysView";
import type { YearOption } from "../attendance/HolidayForm";
import SavedAttendanceReview from "../attendance/SavedAttendanceReview";
import { saveWeeklyOffs } from "../attendance/holiday-actions";

const WEEKS = ["1st", "2nd", "3rd", "4th", "5th"];
const BOX = { width: 18, height: 18, accentColor: "var(--marigold-deep)", flex: "none" } as const;

/** Settings → Academic Calendar: weekly holidays, with a calendar that previews them before saving. */
export default function AcademicCalendarPanel({ calendar, classes, years, today }: { calendar: SchoolCalendar; classes: ClassRef[]; years: YearOption[]; today: string }) {
  const [offs, setOffs] = useState(calendar.weeklyOffs);
  const [custom, setCustom] = useState(weeklyOptionsFrom(calendar.weeklyOffs) === null);
  const [selected, setSelected] = useState(today);
  const [review, setReview] = useState<ReviewRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const editor = useHolidayEditor({ classes, years, today, onSelect: setSelected });

  const options: WeeklyOptions = weeklyOptionsFrom(offs) ?? { sunday: offs.includes("0-1"), secondSaturday: offs.includes("6-2"), fourthSaturday: offs.includes("6-4") };

  function change(next: string[]) {
    setOffs(next);
    setSaved(false);
    setError(null);
  }
  function setOption(x: Partial<WeeklyOptions>) {
    setCustom(false);
    change(weeklyOffsFromOptions({ ...options, ...x }));
  }

  const choices = [
    { label: "Sunday off", on: !custom && options.sunday, flip: () => setOption({ sunday: custom || !options.sunday }) },
    { label: "Second Saturday off", on: !custom && options.secondSaturday, flip: () => setOption({ secondSaturday: custom || !options.secondSaturday }) },
    { label: "Fourth Saturday off", on: !custom && options.fourthSaturday, flip: () => setOption({ fourthSaturday: custom || !options.fourthSaturday }) },
    { label: "Every Saturday working", on: !custom && !options.secondSaturday && !options.fourthSaturday, flip: () => setOption({ secondSaturday: false, fourthSaturday: false }) },
    { label: "Custom weekly schedule", on: custom, flip: () => (custom ? setOption({}) : setCustom(true)) },
  ];

  function save(confirmed: boolean) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await saveWeeklyOffs(offs, confirmed);
        if (res.error) setError(res.error);
        else if (res.review) setReview(res.review);
        else {
          setReview(null);
          setSaved(true);
        }
      } catch (e) {
        setError(friendlyError(e, "The weekly holidays weren't saved. Please try again."));
      }
    });
  }

  return (
    <div>
      <div className="mono" style={{ fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--faint)", marginBottom: 2 }}>
        Academic calendar
      </div>
      <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 16 }}>
        Weekly offs close attendance and are left out of attendance percentages. Add single holidays in{" "}
        <Link href="/app/attendance?view=holidays" style={{ color: "var(--marigold-deep)", fontWeight: 600 }}>
          Attendance, Holidays
        </Link>
        .
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        <section style={{ flex: "1.2 1 300px", minWidth: 0 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 8 }}>Weekly holidays</div>
          {choices.map((c) => (
            <label key={c.label} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 46, borderTop: "1px solid var(--line)", cursor: "pointer", fontSize: 13.5, fontWeight: 600 }}>
              <input type="checkbox" checked={c.on} onChange={c.flip} style={BOX} />
              {c.label}
            </label>
          ))}
          {custom && (
            <div style={{ overflowX: "auto", borderTop: "1px solid var(--line)", paddingTop: 10 }}>
              <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>Tick the days that are off in each week of the month.</div>
              <table style={{ width: "100%", minWidth: 380, borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ fontSize: 11.5, color: "var(--faint)" }}>
                    <th scope="col" style={{ textAlign: "left", padding: "6px 0" }}>Day</th>
                    {WEEKS.map((w) => (
                      <th key={w} scope="col">{w}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                    <tr key={d}>
                      <th scope="row" style={{ textAlign: "left", fontWeight: 600, padding: "7px 0", borderTop: "1px solid var(--line)" }}>{WEEKDAY_NAMES[d]}</th>
                      {WEEKS.map((w, i) => {
                        const key = `${d}-${i + 1}`;
                        const on = offs.includes(key);
                        return (
                          <td key={w} style={{ textAlign: "center", borderTop: "1px solid var(--line)" }}>
                            <input type="checkbox" aria-label={`${w} ${WEEKDAY_NAMES[d]} off`} checked={on} onChange={() => change(on ? offs.filter((k) => k !== key) : [...offs, key])} style={BOX} />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
            {!review && <FormError message={error} />}
            {saved && <SuccessBanner message="Weekly holidays saved." />}
            <button type="button" onClick={() => save(false)} disabled={pending} style={{ fontFamily: "inherit", alignSelf: "flex-start", background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: pending ? "default" : "pointer", opacity: pending ? 0.7 : 1 }}>
              {pending ? "Saving…" : "Save weekly holidays"}
            </button>
          </div>
        </section>
        <div style={{ flex: "1 1 320px", minWidth: 0 }}>
          <HolidayCalendarCard calendar={{ ...calendar, weeklyOffs: offs }} classes={classes} selected={selected} onSelect={setSelected} onAdd={editor.onAdd} onEdit={editor.onEdit} onMakeWorking={editor.onMakeWorking} />
        </div>
      </div>
      {editor.popup}
      {review && (
        <SavedAttendanceReview
          title="Attendance is already saved on these weekly offs"
          intro="Review these records before you save the weekly holidays."
          confirmLabel="Keep records and save"
          rows={review}
          pending={pending}
          error={error}
          onBack={() => !pending && setReview(null)}
          onConfirm={() => save(true)}
        />
      )}
    </div>
  );
}
