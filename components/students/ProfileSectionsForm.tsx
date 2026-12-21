"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { PROFILE_SECTIONS, type FieldDef, type ProfileErrors, type ProfileKey, type ProfileValues } from "@/lib/student-profile";
import { INDIAN_STATES_AND_UTS, BLOOD_GROUPS } from "@/lib/indian";
import { FieldError } from "@/components/form/FormMessages";

// The sectioned student detail inputs (Nayan, 2026-12-21), shared by Add
// student, Edit details and the Admissions application form. Controlled,
// so nothing typed is lost when the server rejects a save.
//
// Nayan (2026-12-21): one form with all sections on it, using the full
// screen width rather than one long narrow page. Sections sit side by side
// where they fit and stack on narrow screens. When a save comes back with
// problems, the first field with one is brought into view.

export type ExtraSection = { id: string; title: string; content: ReactNode; errorKeys: string[] };

export const formGrid: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 14 };
const hintStyle: React.CSSProperties = { display: "block", marginTop: 4, fontSize: 11.5, fontWeight: 400, color: "var(--muted)" };
const noteStyle: React.CSSProperties = { fontWeight: 400, color: "var(--muted)" };

export function FormSection({ n, title, children, bare }: { n?: number; title: string; children: ReactNode; bare?: boolean }) {
  return (
    <section style={{ borderTop: bare ? undefined : "1px solid var(--line)", paddingTop: bare ? 0 : 16, display: "flex", flexDirection: "column", gap: 14 }}>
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
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 16 }}>
            {sec.groups.map((g) => (
              <fieldset key={g.title} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 14, margin: 0, minWidth: 0 }}>
                <legend style={{ fontSize: 13, fontWeight: 800, padding: "0 6px" }}>{g.title}</legend>
                <div style={formGrid}>{g.fields.map(field)}</div>
              </fieldset>
            ))}
          </div>
        ),
    })),
    ...extraSections,
  ];
  const errs = errors as Record<string, string | undefined>;

  // A failed save: bring the first field with a problem into view.
  const rootRef = useRef<HTMLDivElement>(null);
  const errorSignature = Object.keys(errs).filter((k) => errs[k]).join(",");
  useEffect(() => {
    if (!errorSignature) return;
    const el = rootRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }, [errorSignature]);

  // Wide sections (parents, Other details) take the full row; the others sit
  // side by side when the screen is wide enough and stack when it isn't.
  const WIDE = new Set(["parents", "address", "other"]);

  return (
    <div ref={rootRef} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 440px), 1fr))", gridAutoFlow: "row dense", gap: 16, alignItems: "start" }}>
      {steps.map((st, i) => (
        <div key={st.id} style={{ gridColumn: WIDE.has(st.id) ? "1 / -1" : undefined, gridRow: st.id === "health" ? "span 2" : undefined, border: "1px solid var(--line)", borderRadius: 12, padding: 16, minWidth: 0, background: "var(--card)" }}>
          <FormSection n={i + 1} title={st.title} bare>
            {st.content}
          </FormSection>
        </div>
      ))}
    </div>
  );
}
