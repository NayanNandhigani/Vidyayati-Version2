"use client";

import { useKeepFormValues } from "@/components/form/useKeepFormValues";
import { useActionState, useState } from "react";
import { createInvoice, type InvoiceFormState } from "./actions";

const initialState: InvoiceFormState = {};

export default function NewInvoiceForm({ schools, plans, defaultSchoolId, onClose }: { schools: { id: string; name: string }[]; plans: { id: string; name: string; price: number }[]; defaultSchoolId?: string; onClose: () => void }) {
  const [state, formAction, pending] = useActionState(createInvoice, initialState);
  const keep = useKeepFormValues(state);
  const [planId, setPlanId] = useState("");
  const [amount, setAmount] = useState("");

  function handlePlanChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const id = e.target.value;
    setPlanId(id);
    const plan = plans.find((p) => p.id === id);
    if (plan) setAmount(String(plan.price));
  }

  return (
    <form ref={keep.ref} onSubmit={keep.capture} action={formAction} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <label className="field">
        School
        <select className="in" name="schoolId" required defaultValue={defaultSchoolId ?? ""}>
          <option value="" disabled>
            Select school
          </option>
          {schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Plan (optional — prefills the amount below)
        <select className="in" name="planId" value={planId} onChange={handlePlanChange}>
          <option value="">No plan — custom amount</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · ₹{p.price.toLocaleString("en-IN")}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Billing period
        <input className="in" name="billingPeriod" required placeholder="2026-27" />
      </label>
      <label className="field">
        Amount (₹)
        <input className="in mono" type="number" name="amount" required min={0} placeholder="185000" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label className="field">
        Due date
        <input className="in mono" type="date" name="dueDate" required />
      </label>
      {state.createdInvoiceId && !pending && (
        <div style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--good)", background: "var(--good-tint)", borderRadius: 8, padding: "8px 11px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span style={{ flex: 1 }}>Invoice created ✓</span>
          <a href={`/api/subscriptions/invoices/${state.createdInvoiceId}/pdf`} style={{ color: "var(--marigold-deep)", textDecoration: "none" }}>
            Download PDF ↓
          </a>
          <a href={`/api/subscriptions/invoices/${state.createdInvoiceId}/pdf?view=1`} target="_blank" rel="noopener" style={{ color: "var(--marigold-deep)", textDecoration: "none" }}>
            Print 🖨
          </a>
        </div>
      )}
      {state.error && (
        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--critical)", background: "var(--critical-tint)", border: "1px solid var(--critical-border)", borderRadius: 8, padding: "8px 11px" }}>
          {state.error}
        </p>
      )}
      <div style={{ display: "flex", gap: 10 }}>
        <button type="submit" disabled={pending} style={{ background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13.5, fontWeight: 700, cursor: pending ? "default" : "pointer" }}>
          {pending ? "Creating…" : "Create invoice"}
        </button>
        <button type="button" onClick={onClose} style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 18px", fontSize: 13.5, fontWeight: 600, cursor: "pointer", color: "var(--ink)" }}>
          {state.createdInvoiceId ? "Close" : "Cancel"}
        </button>
      </div>
    </form>
  );
}
