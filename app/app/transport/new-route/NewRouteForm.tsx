"use client";

import { useKeepFormValues } from "@/components/form/useKeepFormValues";
import { useActionState } from "react";
import Link from "next/link";
import { createRoute, type FormState } from "../actions";

const initialState: FormState = {};

export default function NewRouteForm({ vehicles }: { vehicles: { id: string; vehicleNo: string }[] }) {
  const [state, formAction, pending] = useActionState(createRoute, initialState);
  const keep = useKeepFormValues(state);

  return (
    <form ref={keep.ref} onSubmit={keep.capture} action={formAction} style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 420 }}>
      <label className="field">
        Route name
        <input className="in" name="name" required placeholder="Route 7 · Sunrise Colony" />
      </label>
      <label className="field">
        Vehicle <span style={{ fontWeight: 400, color: "var(--muted)" }}>(optional — set one up in the Vehicles tab first, or assign later)</span>
        <select className="in" name="vehicleId">
          <option value="">Not assigned yet</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.vehicleNo}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Trip of this vehicle
        <select className="in" name="tripNumber" defaultValue="1">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option key={n} value={n}>
              Trip {n}
            </option>
          ))}
        </select>
        <span style={{ fontSize: 11, color: "var(--faint)" }}>Routes on the same vehicle and trip share its seats. A different trip gets the full seat count.</span>
      </label>
      <label className="field">
        Transport fee (₹ per year)
        <input className="in mono" type="number" min={0} name="feeAmount" placeholder="12000" />
        <span style={{ fontSize: 11, color: "var(--faint)" }}>Each student on this route pays this for the year, split over their class&apos;s Transport terms.</span>
      </label>
      {state.error && (
        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--critical)", background: "var(--critical-tint)", border: "1px solid var(--critical-border)", borderRadius: 8, padding: "8px 11px" }}>
          {state.error}
        </p>
      )}
      <div style={{ display: "flex", gap: 10 }}>
        <button type="submit" disabled={pending} style={{ background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13.5, fontWeight: 700, cursor: pending ? "default" : "pointer", opacity: pending ? 0.7 : 1 }}>
          {pending ? "Saving…" : "Add route"}
        </button>
        <Link href="/app/transport?tab=routes" style={{ background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 18px", fontSize: 13.5, fontWeight: 600, textDecoration: "none", color: "var(--ink)" }}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
