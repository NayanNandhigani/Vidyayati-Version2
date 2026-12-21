"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { PROFILE_SECTIONS, type FieldDef, type ProfileErrors, type ProfileKey, type ProfileValues } from "@/lib/student-profile";
import { INDIAN_STATES_AND_UTS, BLOOD_GROUPS } from "@/lib/indian";
import { FieldError } from "@/components/form/FormMessages";

// The sectioned student detail inputs (Nayan, 2026-12-21), shared by Add
// student, Edit details and the Admissions application form. Controlled,
// so nothing typed is lost when the server rejects a save.
//
// Nayan (2026-12-21): the form must fit the screen, not be one long page.
// So it shows one section at a time, picked from the section tabs or with
// Back / Next. Tabs and columns wrap on narrow screens. When a save comes
// back with problems, the form opens the first section that has one, and
// every section with a problem is marked in the tabs.

export type ExtraSection = { id: string; title: string; content: ReactNode; errorKeys: string[] };

export const formGrid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 };
const hintStyle: React.CSSProperties = { display: "block", marginTop: 4, fontSize: 11.5, fontWeight: 400, color: "var(--muted)" };
const noteStyle: React.CSSProperties = { fontWeight: 400, color: "var(--muted)" };

export function FormSection({ n, title, children }: { n?: number; title: string; children: ReactNode }) {
  return (
    <section style={{ borderTop: "1px solid var(--line)", paddingTop: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        {n != null && (
          <span className="mono" style={{ fontSize: 11, color: "var(--marigold-deep)", fontWeight: 600 }}>
            {String(n).padStart(2, "0")}
          </span>
        )}
        <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800 }}>{title}</h3>
      </div>
      {children}
    </section>
  );
}

export default function ProfileSectionsForm({
  value,
  onChange,
  errors,
  today,
  disabled,
  required = [],
  studentExtra,
  hide = [],
  extraSections = [],
  studentErrorKeys = [],
}: {
  value: ProfileValues;
  onChange: (next: ProfileValues) => void;
  errors: ProfileErrors;
  today: string;
  disabled?: boolean;
  required?: ProfileKey[];
  studentExtra?: ReactNode; // e.g. the Class picker, shown inside Student details
  hide?: ProfileKey[];
  extraSections?: ExtraSection[]; // after the seven, e.g. Other details
  studentErrorKeys?: string[]; // errors shown by studentExtra, e.g. classId
}) {
  const set = (key: ProfileKey, v: string) => onChange({ ...value, [key]: v });

  const input = (fd: FieldDef) => {
    const common = { value: value[fd.key], disabled, "aria-invalid": !!errors[fd.key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(fd.key, e.target.value) };
    switch (fd.kind) {
      case "textarea":
        return <textarea className="in" rows={2} placeholder={fd.placeholder} {...common} />;
      case "date":
        return <input className="in mono" type="date" max={today} {...common} />;
      case "gender":
        return (
          <select className="in" {...common}>
            <option value="">Not specified</option>
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
            <option value="OTHER">Other</option>
          </select>
        );
      case "bloodGroup":
        return (
          <select className="in" {...common}>
            <option value="">Not specified</option>
            {BLOOD_GROUPS.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
            {value[fd.key] && !(BLOOD_GROUPS as readonly string[]).includes(value[fd.key]) && <option value={value[fd.key]}>{value[fd.key]}</option>}
          </select>
        );
      case "state":
        return (
          <select className="in" {...common}>
            <option value="">Select state / UT</option>
            {INDIAN_STATES_AND_UTS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
            {value[fd.key] && !(INDIAN_STATES_AND_UTS as readonly string[]).includes(value[fd.key]) && <option value={value[fd.key]}>{value[fd.key]}</option>}
          </select>
        );
      case "mobile":
        return <input className="in mono" inputMode="tel" maxLength={16} placeholder={fd.placeholder} {...common} />;
      case "email":
        return <input className="in" type="email" maxLength={120} placeholder={fd.placeholder} {...common} />;
      case "aadhaar":
        return <input className="in mono" inputMode="numeric" maxLength={14} autoComplete="off" placeholder={fd.placeholder} {...common} />;
      case "pin":
        return <input className="in mono" inputMode="numeric" maxLength={6} placeholder={fd.placeholder} {...common} />;
      case "digits":
        return <input className="in mono" inputMode="numeric" maxLength={20} placeholder={fd.placeholder} {...common} />;
      default:
        return <input className="in" maxLength={fd.key.endsWith("Name") ? 80 : 120} placeholder={fd.placeholder} {...common} />;
    }
  };

  const field = (fd: FieldDef) =>
    hide.includes(fd.key) ? null : (
      <label key={fd.key} className="field" style={{ minWidth: 0 }}>
        <span>
          {fd.label}
          {required.includes(fd.key) && <span style={{ color: "var(--critical)" }}> *</span>}
          {fd.optionalNote && <span style={noteStyle}> {fd.optionalNote}</span>}
        </span>
        {input(fd)}
        {errors[fd.key] ? <FieldError message={errors[fd.key]} /> : fd.hint ? <span style={hintStyle}>{fd.hint}</span> : null}
      </label>
    );

  const steps = [
    ...PROFILE_SECTIONS.map((sec) => ({
      id: sec.id,
      title: sec.title,
      errorKeys: [...sec.groups.flatMap((g) => g.fields.map((f) => f.key as string)), ...(sec.id === "student" ? studentErrorKeys : [])],
      content:
        sec.groups.length === 1 ? (
          <div style={formGrid}>
            {sec.groups[0]!.fields.map(field)}
            {sec.id === "student" && studentExtra}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
            {sec.groups.map((g) => (
              <fieldset key={g.title} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 14, margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 12 }}>
                <legend style={{ fontSize: 13, fontWeight: 800, padding: "0 6px" }}>{g.title}</legend>
                {g.fields.map(field)}
              </fieldset>
            ))}
          </div>
        ),
    })),
    ...extraSections,
  ];
  const errs = errors as Record<string, string | undefined>;
  const hasError = steps.map((st) => st.errorKeys.some((k) => !!errs[k]));

  const [active, setActive] = useState(0);
  const topRef = useRef<HTMLDivElement>(null);
  const go = (i: number) => {
    setActive(i);
    topRef.current?.scrollIntoView({ block: "nearest" });
  };

  // A failed save: open the first section that has a problem.
  const firstError = hasError.indexOf(true);
  const errorSignature = Object.keys(errs).filter((k) => errs[k]).join(",");
  useEffect(() => {
    if (firstError >= 0) setActive(firstError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorSignature]);

  const step = steps[Math.min(active, steps.length - 1)]!;
  const navBtn: React.CSSProperties = { borderRadius: 8, padding: "0 16px", minHeight: 40, fontSize: 13, fontWeight: 700, cursor: "pointer" };

  return (
    <div ref={topRef} style={{ display: "flex", flexDirection: "column", gap: 16, scrollMarginTop: 12 }}>
      <div role="tablist" aria-label="Form sections" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {steps.map((st, i) => {
          const on = i === active;
          return (
            <button
              key={st.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => go(i)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                minHeight: 36,
                padding: "0 12px",
                borderRadius: 999,
                fontSize: 12.5,
                fontWeight: on ? 800 : 600,
                cursor: "pointer",
                border: `1px solid ${hasError[i] ? "var(--critical)" : on ? "var(--marigold-deep)" : "var(--line)"}`,
                background: on ? "var(--marigold-tint)" : "var(--card)",
                color: hasError[i] ? "var(--critical)" : on ? "var(--marigold-deep)" : "var(--ink)",
              }}
            >
              <span className="mono" style={{ fontSize: 11 }}>
                {i + 1}
              </span>
              {st.title}
              {hasError[i] && <span aria-label="has a problem">!</span>}
            </button>
          );
        })}
      </div>

      <FormSection n={active + 1} title={step.title}>
        {step.content}
      </FormSection>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button type="button" onClick={() => go(active - 1)} disabled={active === 0} style={{ ...navBtn, background: "var(--card)", border: "1px solid var(--line)", color: "var(--ink)", opacity: active === 0 ? 0.45 : 1, cursor: active === 0 ? "default" : "pointer" }}>
          ← Back
        </button>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>
          Section {active + 1} of {steps.length}
        </span>
        <button type="button" onClick={() => go(active + 1)} disabled={active === steps.length - 1} style={{ ...navBtn, background: "var(--card)", border: "1px solid var(--marigold-deep)", color: "var(--marigold-deep)", opacity: active === steps.length - 1 ? 0.45 : 1, cursor: active === steps.length - 1 ? "default" : "pointer" }}>
          Next →
        </button>
      </div>
    </div>
  );
}
