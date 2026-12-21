"use client";

import type { ReactNode } from "react";
import type { StudentDetails, StudentDetailErrors } from "@/lib/student-fields";
import type { ProfileErrors, ProfileValues } from "@/lib/student-profile";
import { STUDENT_CATEGORIES } from "@/lib/indian";
import { classAgeWarning } from "@/lib/validation";
import { FieldError } from "@/components/form/FormMessages";
import ProfileSectionsForm, { formGrid } from "./ProfileSectionsForm";

// The student detail inputs shared by "Add student" and the profile's
// "Edit details": the seven sections Nayan specified (2026-12-21), then
// "Other details" for the older fields kept alongside them. Controlled,
// so nothing typed is ever lost when the server rejects a save.


export default function StudentDetailsFields({
  value,
  onChange,
  errors,
  today,
  grade,
  classField,
}: {
  value: StudentDetails;
  onChange: (next: StudentDetails) => void;
  errors: StudentDetailErrors;
  today: string;
  grade: string | null; // the class the student is (or will be) in, for the age check
  classField?: ReactNode; // the Class picker, shown in Student details (Add student only)
}) {
  const set = <K extends keyof StudentDetails>(key: K, v: StudentDetails[K]) => onChange({ ...value, [key]: v });
  const ageWarning = value.dob && grade && !errors.dob ? classAgeWarning(value.dob, grade) : null;

  const text = (key: keyof StudentDetails, label: ReactNode, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="field" style={{ minWidth: 0 }}>
      <span>{label}</span>
      <input className="in" value={String(value[key] ?? "")} onChange={(e) => set(key, e.target.value as never)} aria-invalid={!!errors[key]} {...props} />
      <FieldError message={errors[key]} />
    </label>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <ProfileSectionsForm
        value={value}
        onChange={(next: ProfileValues) => onChange({ ...value, ...next })}
        errors={errors as ProfileErrors}
        today={today}
        required={["firstName", "lastName"]}
        studentExtra={
          <>
            {classField}
            {ageWarning && <div style={{ gridColumn: "1 / -1", fontSize: 12, fontWeight: 600, color: "var(--warn)" }}>{ageWarning}</div>}
          </>
        }
        extraSections={[
          {
            id: "other",
            title: "Other details",
            errorKeys: ["guardianName", "primaryMobile", "email", "apaarId", "category", "previousSchoolName", "admissionDate", "rollNumber", "address", "medicalNotes"],
            content: (
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={formGrid}>
            {text("guardianName", <>Guardian&apos;s name</>, { maxLength: 80 })}
            {text("primaryMobile", <>Primary mobile</>, { inputMode: "tel", maxLength: 16, placeholder: "98765 43210", className: "in mono" })}
            {text("email", <>Primary email</>, { type: "email", maxLength: 120, placeholder: "parent@example.com" })}
            {text("apaarId", <>APAAR ID</>, { inputMode: "numeric", maxLength: 14, className: "in mono" })}
            <label className="field" style={{ minWidth: 0 }}>
              <span>Category</span>
              <select className="in" value={value.category} onChange={(e) => set("category", e.target.value as StudentDetails["category"])} aria-invalid={!!errors.category}>
                <option value="">Not specified</option>
                {STUDENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <FieldError message={errors.category} />
            </label>
            {text("previousSchoolName", <>Previous school</>, { maxLength: 160 })}
            <label className="field" style={{ minWidth: 0 }}>
              <span>Admission date</span>
              <input className="in mono" type="date" max={today} value={value.admissionDate} onChange={(e) => set("admissionDate", e.target.value)} aria-invalid={!!errors.admissionDate} />
              <FieldError message={errors.admissionDate} />
            </label>
            {text("rollNumber", <>Roll number</>, { maxLength: 20 })}
          </div>
          <label className="field">
            <span>Current / correspondence address</span>
            <textarea className="in" rows={2} maxLength={500} value={value.address} onChange={(e) => set("address", e.target.value)} placeholder="Only if different from the residential address" aria-invalid={!!errors.address} />
            <FieldError message={errors.address} />
          </label>
          <label className="field">
            <span>Other medical notes</span>
            <textarea className="in" rows={2} maxLength={1000} value={value.medicalNotes} onChange={(e) => set("medicalNotes", e.target.value)} />
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, minHeight: 32 }}>
            <input type="checkbox" checked={value.rteQuota} onChange={(e) => set("rteQuota", e.target.checked)} />
            Admitted under the RTE quota
          </label>
        </div>
            ),
          },
        ]}
        studentErrorKeys={["classId"]}
      />
    </div>
  );
}
