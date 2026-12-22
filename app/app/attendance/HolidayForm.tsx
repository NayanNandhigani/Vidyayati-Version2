"use client";

import { useState, useTransition, type ReactNode } from "react";
import Modal from "@/components/Modal";
import { FieldError, FormError } from "@/components/form/FormMessages";
import { friendlyError } from "@/lib/friendly-error";
import {
  HOLIDAY_TYPES, SPECIAL_EVENT, SPECIAL_WORKING_DAY, classListText, dateRangeText, forcesWorkingDay, validateHoliday,
  type ClassRef, type HolidayFieldErrors, type HolidayInput, type ReviewRow,
} from "@/lib/holidays";
import { saveHoliday, setHolidayCancelled } from "./holiday-actions";
import SavedAttendanceReview from "./SavedAttendanceReview";

export type YearOption = { id: string; label: string; startDate: string; endDate: string; isCurrent: boolean };

/** The academic year a date falls in, else the active one. */
export const yearForDate = (years: YearOption[], date: string) => (years.find((y) => date && y.startDate <= date && date <= y.endDate) ?? years.find((y) => y.isCurrent) ?? null)?.id ?? null;

export const blankHoliday = (years: YearOption[], today: string, x: Partial<HolidayInput> = {}): HolidayInput => ({
  id: null, name: "", type: "", from: "", to: "", dayType: "FULL_DAY", appliesTo: "ENTIRE_SCHOOL", classIds: [], academicYearId: yearForDate(years, x.from ?? today), nonWorkingDay: true, description: "", ...x,
});

function effectText(f: HolidayInput, cancelled: boolean, classes: ClassRef[]): string {
  if (cancelled) return "This holiday is cancelled. Attendance is open for these dates.";
  if (f.type === SPECIAL_WORKING_DAY) return "This date becomes a working day, even if it is a weekly off. Attendance opens.";
  const who = f.appliesTo === "STAFF" ? "staff" : f.appliesTo === "STUDENTS" ? "all students" : f.appliesTo === "CLASSES" ? (f.classIds.length ? classListText(f.classIds, classes) : "the selected classes") : "students and staff";
  if (f.dayType === "HALF_DAY") return `Attendance stays open for ${who}, and the half day counts as a working day.`;
  if (!f.nonWorkingDay) return `Attendance stays open for ${who}, and the date counts as a working day.`;
  return `Attendance will be closed for ${who}, and the date will not count in their attendance percentage.`;
}

const label = { display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600, color: "var(--muted)" } as const;
const toggle = (on: boolean) => ({ minHeight: 38, minWidth: 44, padding: "0 12px", borderRadius: 8, fontFamily: "inherit", fontSize: 13, fontWeight: 700, border: `1px solid ${on ? "var(--ink)" : "var(--line)"}`, background: on ? "var(--ink)" : "var(--card)", color: on ? "#fff" : "var(--ink)" });

function Field({ text, error, children }: { text: string; error?: string; children: ReactNode }) {
  return (
    <label className="field" style={label}>
      {text}
      {children}
      <FieldError message={error} />
    </label>
  );
}

type Props = { initial: HolidayInput; cancelled?: boolean; classes: ClassRef[]; years: YearOption[]; onClose: () => void; onSaved: (date: string) => void };

/** Add Holiday / Edit Holiday popup. */
export default function HolidayForm({ initial, cancelled = false, classes, years, onClose, onSaved }: Props) {
  const [f, setF] = useState(initial);
  const [errors, setErrors] = useState<HolidayFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<{ rows: ReviewRow[]; confirm: () => void; restoring: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  // Classes of the chosen year; all of them if that year has none set up.
  const ofYear = classes.filter((c) => c.yearId === f.academicYearId);
  const options = ofYear.length ? ofYear : classes;

  function update(x: Partial<HolidayInput>) {
    setError(null);
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in x) && !(k === "to" && x.from))));
    setF((prev) => {
      const next = { ...prev, ...x };
      if (x.from !== undefined) {
        if (!next.to || next.to < x.from) next.to = x.from;
        next.academicYearId = yearForDate(years, x.from);
      }
      if (next.academicYearId !== prev.academicYearId) {
        const own = classes.filter((c) => c.yearId === next.academicYearId).map((c) => c.id);
        if (own.length) next.classIds = next.classIds.filter((id) => own.includes(id));
      }
      if (x.type !== undefined || x.dayType !== undefined) next.nonWorkingDay = !forcesWorkingDay(next) && next.type !== SPECIAL_EVENT;
      return next;
    });
  }

  function run(action: (confirmed: boolean) => ReturnType<typeof saveHoliday>, confirmed: boolean, restoring: boolean) {
    setError(null);
    startTransition(async () => {
      try {
        const res = await action(confirmed);
        if (res.error) {
          setError(res.error);
          setErrors(res.fieldErrors ?? {});
          if (res.fieldErrors) setReview(null);
        } else if (res.review) setReview({ rows: res.review, confirm: () => run(action, true, restoring), restoring });
        else onSaved(f.from);
      } catch (e) {
        setError(friendlyError(e, "The holiday wasn't saved. Please try again."));
      }
    });
  }

  function submit() {
    const found = validateHoliday(f);
    setErrors(found);
    if (Object.keys(found).length) return setError("Please fix the highlighted fields.");
    run((confirmed) => saveHoliday(f, confirmed), false, false);
  }

  if (review) {
    return (
      <SavedAttendanceReview
        title={`Attendance is already saved for ${dateRangeText(f.from, f.to)}`}
        intro={`Review these records before you ${review.restoring ? "change" : "save"} “${f.name.trim()}”.`}
        confirmLabel={review.restoring ? "Keep records and continue" : "Keep records and save holiday"}
        rows={review.rows}
        pending={pending}
        error={error}
        onBack={() => !pending && setReview(null)}
        onConfirm={review.confirm}
      />
    );
  }

  const locked = forcesWorkingDay(f);
  return (
    <Modal title={f.id ? "Edit Holiday" : "Add Holiday"} onClose={onClose} width={780}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!pending) submit();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 14, padding: 2 }}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: "14px 18px", alignItems: "start" }}>
          <Field text="Holiday name *" error={errors.name}>
            <input className="in" type="text" autoFocus maxLength={100} value={f.name} placeholder="Example: Diwali" onChange={(e) => update({ name: e.target.value })} />
          </Field>
          <Field text="Holiday type *" error={errors.type}>
            <select className="in" value={f.type} onChange={(e) => update({ type: e.target.value })}>
              <option value="">Select type</option>
              {HOLIDAY_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field text="Start date *" error={errors.from}>
            <input className="in" type="date" value={f.from} onChange={(e) => update({ from: e.target.value })} />
          </Field>
          <Field text="End date *" error={errors.to}>
            <input className="in" type="date" value={f.to} min={f.from || undefined} onChange={(e) => update({ to: e.target.value })} />
          </Field>
          <Field text="Full day / Half day">
            <select className="in" value={f.dayType} onChange={(e) => update({ dayType: e.target.value as HolidayInput["dayType"] })}>
              <option value="FULL_DAY">Full day</option>
              <option value="HALF_DAY">Half day</option>
            </select>
          </Field>
          <Field text="Applies to">
            <select className="in" value={f.appliesTo} onChange={(e) => update({ appliesTo: e.target.value as HolidayInput["appliesTo"] })}>
              <option value="ENTIRE_SCHOOL">Entire school</option>
              <option value="STUDENTS">Students</option>
              <option value="STAFF">Staff</option>
              <option value="CLASSES">Selected classes</option>
            </select>
          </Field>
          {f.appliesTo === "CLASSES" && (
            <div role="group" aria-label="Classes" style={{ ...label, gridColumn: "1 / -1" }}>
              Classes *
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {options.length === 0 && <span style={{ fontWeight: 500 }}>No classes have been added yet.</span>}
                {options.map((c) => {
                  const on = f.classIds.includes(c.id);
                  return (
                    <button key={c.id} type="button" aria-pressed={on} onClick={() => update({ classIds: on ? f.classIds.filter((id) => id !== c.id) : [...f.classIds, c.id] })} style={{ ...toggle(on), cursor: "pointer" }}>
                      {c.grade}-{c.section}
                    </button>
                  );
                })}
              </div>
              <FieldError message={errors.classIds} />
            </div>
          )}
          <Field text="Campus">
            <select className="in" value="all" onChange={() => {}}>
              <option value="all">All campuses</option>
              <option value="one" disabled>
                Selected campus (after campuses are added)
              </option>
            </select>
          </Field>
          <Field text="Academic year">
            <select className="in" value={f.academicYearId ?? ""} onChange={(e) => update({ academicYearId: e.target.value || null })}>
              {(years.length === 0 || !f.academicYearId) && <option value="">{years.length ? "Not set" : "No academic year added yet"}</option>}
              {years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
                </option>
              ))}
            </select>
          </Field>
          <Field text="Description (optional)" error={errors.description}>
            <textarea className="in" rows={2} maxLength={500} value={f.description} onChange={(e) => update({ description: e.target.value })} />
          </Field>
          <div role="group" aria-label="Mark as non-working day" style={label}>
            Mark as non-working day
            <div style={{ display: "flex", gap: 8 }}>
              {[true, false].map((v) => (
                <button key={String(v)} type="button" aria-pressed={f.nonWorkingDay === v} disabled={locked && v} onClick={() => update({ nonWorkingDay: v })} style={{ ...toggle(f.nonWorkingDay === v), minWidth: 72, cursor: locked && v ? "not-allowed" : "pointer", opacity: locked && v ? 0.45 : 1 }}>
                  {v ? "Yes" : "No"}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div aria-live="polite" style={{ borderRadius: 8, background: "var(--info-tint)", padding: "10px 14px", fontSize: 13 }}>
          {effectText(f, cancelled, classes)}
        </div>
        <FormError message={error} />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          {f.id && (
            <button type="button" disabled={pending} onClick={() => run((confirmed) => setHolidayCancelled(f.id!, !cancelled, confirmed), false, true)} style={{ fontFamily: "inherit", background: "var(--card)", border: "1px solid var(--critical-border)", borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--critical)" }}>
              {cancelled ? "Restore this holiday" : "Cancel this holiday"}
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onClose} style={{ fontFamily: "inherit", background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--ink)" }}>
            Cancel
          </button>
          <button type="submit" disabled={pending} style={{ fontFamily: "inherit", background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: pending ? "default" : "pointer", opacity: pending ? 0.7 : 1 }}>
            {pending ? "Saving…" : "Save Holiday"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
