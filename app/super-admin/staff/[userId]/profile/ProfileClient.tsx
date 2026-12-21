"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { EMPLOYMENT_TYPES } from "@/lib/platform-staff-profile";
import { reviewStaffProfile, saveEmployment, setStaffDocumentStatus, type EmploymentState } from "../../profile-actions";
import s from "@/app/super-admin/my-profile/profile.module.css";

/** Shows a sensitive value masked until the Super Admin presses Show. */
export function Reveal({ masked, value }: { masked: string; value: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span>
      {shown ? value : masked}
      <button type="button" className={s.linkBtn} style={{ marginLeft: 8 }} onClick={() => setShown(!shown)}>
        {shown ? "Hide" : "Show"}
      </button>
    </span>
  );
}

export function ReviewActions({ userId, status }: { userId: string; status: string }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function run(decision: "verify" | "changes") {
    setError(null);
    start(async () => {
      const res = await reviewStaffProfile(userId, decision, note);
      if (res.error) setError(res.error);
      else {
        setAsking(false);
        setNote("");
      }
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end", flex: "1 1 260px", maxWidth: 420 }}>
      {!asking ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button type="button" className={s.secondary} disabled={pending || status === "NOT_STARTED"} onClick={() => setAsking(true)}>
            Request changes
          </button>
          <button type="button" className={s.primary} style={{ background: "var(--good)" }} disabled={pending || status !== "SUBMITTED"} onClick={() => run("verify")} title={status !== "SUBMITTED" ? "The employee has to submit their profile first" : undefined}>
            {pending ? "Saving…" : status === "VERIFIED" ? "Verified" : "Mark as verified"}
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
          <label className="field">
            What should the employee change?
            <textarea className="in" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The PAN card upload is blurry. Please upload a clearer copy." />
          </label>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" className={s.secondary} onClick={() => setAsking(false)} disabled={pending}>
              Cancel
            </button>
            <button type="button" className={s.primary} onClick={() => run("changes")} disabled={pending}>
              {pending ? "Sending…" : "Send back to employee"}
            </button>
          </div>
        </div>
      )}
      {status === "SUBMITTED" && !asking && <div className={s.note}>Verifying also marks every uploaded document as verified.</div>}
      {error && <div className={s.fieldError}>{error}</div>}
    </div>
  );
}

export function DocStatusButton({ documentId, status }: { documentId: string; status: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const next = status === "VERIFIED" ? "TO_REVIEW" : "VERIFIED";
  return (
    <span>
      <button
        type="button"
        className={s.linkBtn}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await setStaffDocumentStatus(documentId, next);
            setError(res.error ?? null);
          })
        }
      >
        {pending ? "Saving…" : status === "VERIFIED" ? "Undo verify" : "Verify"}
      </button>
      {error && <span className={s.fieldError}> {error}</span>}
    </span>
  );
}

type EmploymentValues = { employeeCode: string; dateJoined: string; title: string; department: string; employmentType: string; monthlySalary: string };

const initial: EmploymentState = {};

export function EmploymentCard({ canEdit, userId, values, display }: { canEdit: boolean; userId: string; values: EmploymentValues; display: { dateJoined: string } }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(saveEmployment, initial);
  const fe = state.fieldErrors ?? {};

  useEffect(() => {
    if (state.saved) setEditing(false);
  }, [state.saved]);

  const items: [string, string, boolean?][] = [
    ["Employee ID", values.employeeCode, true],
    ["Joining date", display.dateJoined],
    ["Designation", values.title],
    ["Department", values.department],
    ["Employment type", values.employmentType],
  ];

  return (
    <section className={s.card}>
      <h2 className={s.lb} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11, fontWeight: 700, margin: 0 }}>
        Employment
        {canEdit && !editing && (
          <button type="button" className={s.linkBtn} style={{ marginLeft: "auto", textTransform: "none", letterSpacing: 0 }} onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
      </h2>
      {!editing ? (
        <div className={s.kv}>
          {items.map(([label, v, mono]) => (
            <div key={label} style={{ minWidth: 0 }}>
              <div className={s.lb}>{label}</div>
              <div className={`${s.val} ${mono ? "mono" : ""}`}>{v || <span style={{ color: "var(--faint)", fontWeight: 500 }}>Not set</span>}</div>
            </div>
          ))}
        </div>
      ) : (
        <form action={action} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <input type="hidden" name="userId" value={userId} />
          <div className={s.grid2}>
            <EField label="Employee ID" error={fe.employeeCode}>
              <input className="in mono" name="employeeCode" defaultValue={values.employeeCode} maxLength={20} pattern="[A-Za-z0-9][A-Za-z0-9\-]{0,19}" title="Letters, digits and dashes" placeholder="VY-EMP-0007" style={{ textTransform: "uppercase" }} />
            </EField>
            <EField label="Joining date" error={fe.dateJoined}>
              <input className="in" type="date" name="dateJoined" defaultValue={values.dateJoined} min="2000-01-01" />
            </EField>
            <EField label="Designation" error={fe.title}>
              <input className="in" name="title" defaultValue={values.title} maxLength={80} placeholder="Onboarding Manager" />
            </EField>
            <EField label="Department" error={fe.department}>
              <input className="in" name="department" defaultValue={values.department} maxLength={80} placeholder="Sales" />
            </EField>
            <EField label="Employment type" error={fe.employmentType}>
              <select className="in" name="employmentType" defaultValue={values.employmentType}>
                <option value="">Choose…</option>
                {EMPLOYMENT_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </EField>
            <EField label="Salary, monthly (₹)" error={fe.monthlySalary}>
              <input className="in mono" name="monthlySalary" defaultValue={values.monthlySalary} inputMode="decimal" placeholder="45000" />
            </EField>
          </div>
          {state.error && <div className={s.fieldError}>{state.error}</div>}
          <div className={s.actions}>
            <button type="submit" className={s.primary} disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </button>
            <button type="button" className={s.secondary} onClick={() => setEditing(false)} disabled={pending}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function EField({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="field" style={{ minWidth: 0 }}>
      {label}
      {children}
      {error && <span className={s.fieldError}>{error}</span>}
    </label>
  );
}
