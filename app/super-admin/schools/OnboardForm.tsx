"use client";

import { useKeepFormValues } from "@/components/form/useKeepFormValues";
import { useActionState, useState, type ReactNode } from "react";
import Link from "next/link";
import { onboardSchool, type SchoolFormState } from "./actions";
import { INITIAL_PASSWORD } from "@/lib/initial-password-value";
import {
  SCHOOL_TYPES,
  ONBOARDING_BOARDS,
  OFFERED_CLASSES,
  MAX_SECTIONS_PER_CLASS,
  EARLIEST_ESTABLISHED_YEAR,
  academicYearOptions,
} from "@/lib/school-onboarding";
import { FREE_TRIAL_DAYS, BILLING_CYCLES, annualTotal, perBillAmount, cycleInfo } from "@/lib/subscription-pricing";
import { formatINR } from "@/lib/format";

const initialState: SchoolFormState = {};

// Fields and rules: lib/school-onboarding.ts (Nayan's spec, 2026-12-14).
export default function OnboardForm() {
  const [state, formAction, pending] = useActionState(onboardSchool, initialState);
  const keep = useKeepFormValues(state);
  const [offered, setOffered] = useState<Set<string>>(new Set());

  // 5. Pricing and billing (lib/subscription-pricing.ts)
  const [pricingMode, setPricingMode] = useState<"TRIAL" | "PAID">("TRIAL");
  const [pricePerStudent, setPricePerStudent] = useState("");
  const [studentCount, setStudentCount] = useState("");
  const [billingCycle, setBillingCycle] = useState<string>("YEARLY");
  // Contract dates follow the academic year dates until edited by hand.
  const [contractStart, setContractStart] = useState("");
  const [contractEnd, setContractEnd] = useState("");
  const [firstInvoiceDue, setFirstInvoiceDue] = useState("");
  const [touched, setTouched] = useState({ start: false, end: false, due: false });
  const annual = annualTotal(Number(pricePerStudent) || 0, Number(studentCount) || 0);
  const perBill = perBillAmount(annual, billingCycle);

  const thisYear = new Date().getFullYear();
  const establishedYears = Array.from({ length: thisYear - EARLIEST_ESTABLISHED_YEAR + 1 }, (_, i) => thisYear - i);
  const yearOptions = academicYearOptions(new Date());

  function toggleClass(grade: string, on: boolean) {
    setOffered((prev) => {
      const next = new Set(prev);
      if (on) next.add(grade);
      else next.delete(grade);
      return next;
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Onboard a school</div>
        <Link href="/super-admin/schools" style={{ color: "var(--muted)", fontSize: 17, textDecoration: "none" }}>
          ×
        </Link>
      </div>
      <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 14 }}>Choose a {FREE_TRIAL_DAYS}-day free trial or a paid subscription in section 5. Fields marked * are required.</div>

      <form ref={keep.ref} onSubmit={keep.capture} action={formAction} style={{ display: "flex", flexDirection: "column", gap: 11, overflowY: "auto", flex: 1, minHeight: 0 }}>
        <SectionHeading first>1. School information</SectionHeading>
        <label className="field">
          School name *
          <input className="in" name="name" required maxLength={150} placeholder="e.g. Riverdale Public School" />
        </label>
        <label className="field">
          School code
          <input className="in mono" value="Assigned automatically when the school is created" disabled readOnly />
        </label>
        <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field">
            School type
            <select className="in" name="schoolType" defaultValue="">
              <option value="">Select…</option>
              {SCHOOL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Education board
            <select className="in" name="affiliationBoard" defaultValue="">
              <option value="">Select…</option>
              {ONBOARDING_BOARDS.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field">
            Year established
            <select className="in" name="yearEstablished" defaultValue="">
              <option value="">Select year…</option>
              {establishedYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Board affiliation number
            <input className="in mono" name="affiliationNumber" inputMode="numeric" pattern="[0-9]*" title="Digits only" placeholder="e.g. 3630123" />
          </label>
        </div>
        <label className="field">
          School email
          <input className="in" type="email" name="email" placeholder="e.g. office@school.in" />
        </label>

        <SectionHeading>2. Registered address</SectionHeading>
        <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field">
            Country *
            <input className="in" name="country" required defaultValue="India" />
          </label>
          <label className="field">
            State *
            <input className="in" name="state" required placeholder="e.g. Telangana" />
          </label>
        </div>
        <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field">
            City *
            <input className="in" name="city" required placeholder="e.g. Hyderabad" />
          </label>
          <label className="field">
            Area
            <input className="in" name="area" placeholder="e.g. Banjara Hills" />
          </label>
        </div>
        <label className="field">
          Address line 1 *
          <input className="in" name="addressLine" required placeholder="e.g. 14 MG Road" />
        </label>
        <label className="field">
          PIN code *
          <input className="in mono" name="postalCode" required inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} title="6 digits, can't start with 0" placeholder="e.g. 500034" />
        </label>

        <SectionHeading>3. School management details</SectionHeading>
        <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field">
            Principal name *
            <input className="in" name="principalName" required placeholder="e.g. Sunita Rao" />
          </label>
          <label className="field">
            Principal email *
            <input className="in" type="email" name="principalEmail" required placeholder="e.g. principal@school.in" />
          </label>
        </div>
        <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field">
            School Admin name *
            <input className="in" name="adminName" required placeholder="e.g. Anil Kumar" />
          </label>
          <label className="field">
            School Admin email
            <input className="in" type="email" name="adminEmail" placeholder="e.g. admin@school.in" />
          </label>
        </div>
        <label className="field">
          Admin username * <span style={{ fontWeight: 400, color: "var(--muted)" }}>(used to sign in)</span>
          <input className="in" type="text" name="adminUsername" required placeholder="e.g. anil.kumar" />
        </label>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>
          Initial password: <span className="mono">{INITIAL_PASSWORD}</span>. The admin chooses their own the first time they sign in.
        </div>

        <SectionHeading>4. Academic information</SectionHeading>
        <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label className="field">
            Academic year *
            <select className="in" name="academicYear" required defaultValue={yearOptions[0].label}>
              {yearOptions.map((o) => (
                <option key={o.label} value={o.label}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Academic year start date *
            <input
              className="in"
              type="date"
              name="academicYearStart"
              required
              onChange={(e) => {
                const v = e.target.value;
                if (!touched.start) setContractStart(v);
                if (!touched.due) setFirstInvoiceDue(v);
              }}
            />
          </label>
        </div>
        <label className="field">
          Academic year end date *
          <input
            className="in"
            type="date"
            name="academicYearEnd"
            required
            onChange={(e) => {
              if (!touched.end) setContractEnd(e.target.value);
            }}
          />
        </label>

        <div className="field">
          Classes offered
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
            {OFFERED_CLASSES.map((g) => (
              <label key={g} style={{ display: "inline-flex", alignItems: "center", gap: 5, border: "1px solid var(--line)", borderRadius: 6, padding: "4px 9px", fontSize: 12.5, fontWeight: 500, cursor: "pointer", background: offered.has(g) ? "var(--paper)" : "var(--card)" }}>
                <input type="checkbox" name="classesOffered" value={g} checked={offered.has(g)} onChange={(e) => toggleClass(g, e.target.checked)} />
                {/^\d+$/.test(g) ? `Class ${g}` : g}
              </label>
            ))}
          </div>
        </div>

        {offered.size > 0 && (
          <div className="field">
            Sections per class
            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
              {OFFERED_CLASSES.filter((g) => offered.has(g)).map((g) => (
                <div key={g} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, fontWeight: 500 }}>
                  <span style={{ width: 90 }}>{/^\d+$/.test(g) ? `Class ${g}` : g}</span>
                  <input className="in mono" type="number" name={`sections_${g}`} min={1} max={MAX_SECTIONS_PER_CLASS} defaultValue={1} required style={{ width: 80 }} aria-label={`Sections for ${g}`} />
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>sections, named A, B, C…</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <SectionHeading>5. Pricing and billing</SectionHeading>
        <div className="field">
          Subscription *
          <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
            {(
              [
                { value: "TRIAL", label: `${FREE_TRIAL_DAYS}-day free trial`, hint: "No price, contract or invoice yet." },
                { value: "PAID", label: "Paid subscription", hint: "No free trial. Creates a draft contract and the first invoice." },
              ] as const
            ).map((o) => (
              <label
                key={o.value}
                style={{ flex: "1 1 200px", display: "flex", gap: 8, alignItems: "flex-start", border: `1px solid ${pricingMode === o.value ? "var(--marigold)" : "var(--line)"}`, background: pricingMode === o.value ? "var(--marigold-tint)" : "var(--card)", borderRadius: 8, padding: "9px 11px", cursor: "pointer" }}
              >
                <input type="radio" name="pricingMode" value={o.value} checked={pricingMode === o.value} onChange={() => setPricingMode(o.value)} style={{ marginTop: 2 }} />
                <span>
                  <span style={{ display: "block", fontSize: 13, fontWeight: 600 }}>{o.label}</span>
                  <span style={{ display: "block", fontSize: 11.5, fontWeight: 400, color: "var(--muted)" }}>{o.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        {pricingMode === "PAID" && (
          <>
            <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label className="field">
                Price per student, per year (₹) *
                <input className="in mono" type="number" name="pricePerStudent" required min={0.01} step={0.01} placeholder="e.g. 600" value={pricePerStudent} onChange={(e) => setPricePerStudent(e.target.value)} />
              </label>
              <label className="field">
                Number of students *
                <input className="in mono" type="number" name="studentCount" required min={1} step={1} placeholder="e.g. 850" value={studentCount} onChange={(e) => setStudentCount(e.target.value)} />
              </label>
            </div>
            <label className="field">
              Billing cycle *
              <select className="in" name="billingCycle" required value={billingCycle} onChange={(e) => setBillingCycle(e.target.value)}>
                {BILLING_CYCLES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <div style={{ background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 12px", fontSize: 12.5, display: "flex", flexDirection: "column", gap: 3 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--muted)" }}>Annual fee (price × students)</span>
                <span className="mono" style={{ fontWeight: 600 }}>{formatINR(annual)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--muted)" }}>Each invoice ({cycleInfo(billingCycle).label.toLowerCase()})</span>
                <span className="mono" style={{ fontWeight: 600 }}>{formatINR(perBill)}</span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Amounts are before GST.</div>
            </div>
            <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label className="field">
                Contract start date *
                <input
                  className="in"
                  type="date"
                  name="contractStart"
                  required
                  value={contractStart}
                  onChange={(e) => {
                    setContractStart(e.target.value);
                    setTouched((t) => ({ ...t, start: true }));
                    if (!touched.due) setFirstInvoiceDue(e.target.value);
                  }}
                />
              </label>
              <label className="field">
                Contract end date *
                <input
                  className="in"
                  type="date"
                  name="contractEnd"
                  required
                  value={contractEnd}
                  onChange={(e) => {
                    setContractEnd(e.target.value);
                    setTouched((t) => ({ ...t, end: true }));
                  }}
                />
              </label>
            </div>
            <label className="field">
              First invoice due date *
              <input
                className="in"
                type="date"
                name="firstInvoiceDue"
                required
                value={firstInvoiceDue}
                onChange={(e) => {
                  setFirstInvoiceDue(e.target.value);
                  setTouched((t) => ({ ...t, due: true }));
                }}
              />
            </label>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>
              Creating the school also creates a draft contract (standard School Subscription Agreement) and the first invoice. Both can be downloaded or printed as PDF from Contracts and Subscriptions &amp; Billing.
            </div>
          </>
        )}

        {state.error && (
          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--critical)", background: "var(--critical-tint)", border: "1px solid var(--critical-border)", borderRadius: 8, padding: "8px 11px" }}>
            {state.error}
          </p>
        )}

        <div style={{ display: "flex", gap: 10, marginTop: 6, flex: "none" }}>
          <button type="submit" disabled={pending} style={{ flex: 1, textAlign: "center", background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "10px 0", fontSize: 13.5, fontWeight: 700, cursor: pending ? "default" : "pointer" }}>
            {pending ? "Creating…" : "Create school"}
          </button>
          <Link href="/super-admin/schools" style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "10px 16px", fontSize: 13.5, fontWeight: 600, color: "var(--ink)", textDecoration: "none" }}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

function SectionHeading({ children, first }: { children: ReactNode; first?: boolean }) {
  return (
    <div style={{ borderTop: first ? undefined : "1px solid var(--line)", paddingTop: first ? 0 : 11, marginTop: first ? 0 : 4, fontSize: 11.5, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
      {children}
    </div>
  );
}
