"use client";

import { useState, useTransition } from "react";
import { formatINR } from "@/lib/format";
import { formatIST, parseDateOnly, todayIST } from "@/lib/ist";
import { friendlyError } from "@/lib/friendly-error";
import { unwrap } from "@/lib/unwrap";
import { toast } from "@/components/Toaster";
import { lateFineFor, round2, type Due, type FineRule } from "@/lib/fee-dues";
import { recordPayment } from "./actions";
import { waiveLateFine } from "./depth-actions";

/** What is owed on a line if the money was received on `paidOn`: a fine that is still growing depends on that date. */
function owedOn(due: Due, paidOn: string, rule: FineRule): number {
  const on = parseDateOnly(paidOn);
  if (due.kind !== "fine" || !due.growing || !on) return due.outstanding;
  return Math.max(0, round2(lateFineFor(new Date(`${due.date}T00:00:00.000Z`), on, rule) - due.waived - due.paid));
}

/** Staff tick what the payment is for; each ticked line starts at its full outstanding amount and can be lowered for a part payment. */
export default function RecordPaymentForm({ studentId, dues, fineRule, isAdmin, onDone }: { studentId: string; dues: Due[]; fineRule: FineRule; isAdmin: boolean; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  // Ticked lines only. "" means the untouched default: everything owed.
  const [ticked, setTicked] = useState<Record<string, string>>({});
  const [method, setMethod] = useState("Bank Transfer");
  const [referenceNo, setReferenceNo] = useState("");
  const [paidOn, setPaidOn] = useState(todayIST());
  const [error, setError] = useState<string | null>(null);

  const open = dues.map((d) => ({ ...d, owed: owedOn(d, paidOn, fineRule) })).filter((d) => d.owed > 0);
  const lines = open.filter((d) => d.key in ticked).map((d) => ({ key: d.key, amount: ticked[d.key] === "" ? d.owed : Number(ticked[d.key]) }));
  const total = round2(lines.reduce((s, l) => s + (Number.isFinite(l.amount) ? l.amount : 0), 0));

  function toggle(key: string) {
    setTicked((prev) => {
      const next = { ...prev };
      if (key in next) delete next[key];
      else next[key] = "";
      return next;
    });
  }

  function submit() {
    setError(null);
    if (lines.length === 0) return setError("Tick at least one fee this payment is for.");
    startTransition(async () => {
      try {
        unwrap(await recordPayment({ studentId, lines, method, referenceNo, paidOn }));
        toast.success(`${formatINR(total)} recorded.`);
        onDone();
      } catch (e) {
        setError(friendlyError(e, "Could not record the payment. Please try again."));
      }
    });
  }

  function waive(due: Due) {
    if (!confirm(`Waive ${formatINR(due.outstanding)} (${due.label})?`)) return;
    startTransition(async () => {
      try {
        unwrap(await waiveLateFine(due.id));
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  if (dues.every((d) => d.outstanding <= 0)) return <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Nothing is owed by this student.</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <div style={{ fontSize: 11.5, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>What is this payment for?</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {open.map((d) => {
            const on = d.key in ticked;
            return (
              <div key={d.key} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 9px", borderRadius: 8, background: on ? "var(--marigold-tint)" : "var(--paper)" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0, cursor: "pointer" }}>
                  <input type="checkbox" checked={on} onChange={() => toggle(d.key)} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, overflowWrap: "anywhere" }}>{d.label}</span>
                    <span style={{ display: "block", fontSize: 10.5, color: d.overdue ? "var(--critical)" : "var(--muted)" }}>
                      {formatINR(d.owed)} owed
                      {d.kind === "term" && ` · ${d.overdue ? "was due" : "due"} ${formatIST(d.date, { day: "2-digit", month: "short" })}`}
                      {d.growing && " · grows daily until the term is paid"}
                    </span>
                  </span>
                </label>
                {d.kind === "fine" && isAdmin && !on && (
                  <button type="button" onClick={() => waive(d)} disabled={pending} style={{ background: "none", border: "none", padding: 0, fontSize: 11.5, fontWeight: 700, color: "var(--critical)", cursor: "pointer" }}>
                    Waive
                  </button>
                )}
                {on && (
                  <input
                    className="in mono"
                    type="number"
                    min={0}
                    max={d.owed}
                    step="any"
                    aria-label={`Amount for ${d.label}`}
                    value={ticked[d.key] === "" ? String(d.owed) : ticked[d.key]}
                    onChange={(e) => setTicked((prev) => ({ ...prev, [d.key]: e.target.value === "" ? "0" : e.target.value }))}
                    style={{ width: 92, fontSize: 12, padding: "4px 6px", textAlign: "right" }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <label className="field">
          Payment method
          <select className="in" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option>Bank Transfer</option>
            <option>UPI</option>
            <option>Cash</option>
            <option>Cheque</option>
            <option>Card</option>
          </select>
        </label>
        <label className="field">
          Date received
          <input className="in mono" type="date" max={todayIST()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        </label>
      </div>
      <label className="field">
        Reference / receipt no.
        <input className="in mono" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="TXN-88213" />
      </label>
      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--critical)", background: "var(--critical-tint)", border: "1px solid var(--critical-border)", borderRadius: 8, padding: "8px 11px" }}>
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={submit}
        disabled={pending}
        style={{ background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: 10, fontSize: 13.5, fontWeight: 700, cursor: pending ? "default" : "pointer", opacity: pending ? 0.7 : 1 }}
      >
        {pending ? "Saving…" : total > 0 ? `Record ${formatINR(total)}` : "Record payment"}
      </button>
    </div>
  );
}
