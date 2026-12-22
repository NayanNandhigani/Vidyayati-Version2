"use client";

import { useState, useTransition } from "react";
import InstalmentPriceTable from "@/components/InstalmentPriceTable";
import { busTermAmounts } from "@/lib/fee-dues";
import type { BusFeeTerm } from "@/lib/fee-instalments";
import { friendlyError } from "@/lib/friendly-error";
import { unwrap } from "@/lib/unwrap";
import { saveBusFeeTerms } from "./actions";

export type BusStop = { id: string; name: string; fee: number | null; riders: number };

/** Bus fee terms for the whole school, and what each stop's yearly fee comes to per term. */
export default function BusFeesPanel({ savedTerms, stops, canEdit }: { savedTerms: BusFeeTerm[]; stops: BusStop[]; canEdit: boolean }) {
  const [pending, startTransition] = useTransition();
  const [terms, setTerms] = useState<BusFeeTerm[]>(savedTerms.length > 0 ? savedTerms : [{ term: "Term 1", dueDate: "" }]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const update = (i: number, patch: Partial<BusFeeTerm>) => setTerms((prev) => prev.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));

  function save() {
    setMessage(null);
    startTransition(async () => {
      try {
        const { skipped } = unwrap(await saveBusFeeTerms(terms));
        setMessage({ ok: true, text: skipped.length > 0 ? `Saved. Not changed for ${skipped.join(", ")}, who already paid a term at the old amount.` : "Saved. Students who take the bus are billed on these terms." });
      } catch (e) {
        setMessage({ ok: false, text: friendlyError(e, "Could not save the bus fee terms.") });
      }
    });
  }

  // Billing order (due date, then name): the last term takes the rounding.
  const ordered = [...terms].sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || a.term.localeCompare(b.term));

  return (
    <div className="card" style={{ padding: 20, flex: 1, minHeight: 0, overflowY: "auto" }}>
      <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 2 }}>Bus fee terms</div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 14 }}>
        Each stop&apos;s yearly fee is split equally over these terms, for every class. Set a stop&apos;s fee on the Routes tab.
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 560 }}>
        {terms.map((t, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr) auto", gap: 8 }}>
            <input className="in" aria-label="Term name" value={t.term} disabled={!canEdit} onChange={(e) => update(i, { term: e.target.value })} placeholder="Term name" style={{ fontSize: 12 }} />
            <input className="in mono" aria-label="Due date" type="date" value={t.dueDate} disabled={!canEdit} onChange={(e) => update(i, { dueDate: e.target.value })} style={{ fontSize: 12 }} />
            {canEdit && (
              <button type="button" onClick={() => setTerms((prev) => prev.filter((_, idx) => idx !== i))} style={{ background: "none", border: "none", color: "var(--critical)", cursor: "pointer", fontSize: 12, fontWeight: 700 }}>
                Remove
              </button>
            )}
          </div>
        ))}
      </div>

      {canEdit && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
          <button type="button" onClick={() => setTerms((prev) => [...prev, { term: `Term ${prev.length + 1}`, dueDate: "" }])} style={{ fontSize: 11.5, fontWeight: 700, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}>
            + Add term
          </button>
          <button type="button" onClick={save} disabled={pending} style={{ fontSize: 11.5, fontWeight: 700, background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 6, padding: "6px 12px", cursor: pending ? "default" : "pointer" }}>
            {pending ? "Saving…" : "Save bus fee terms"}
          </button>
        </div>
      )}
      {message && (
        <div role="status" style={{ marginTop: 8, fontSize: 12, color: message.ok ? "var(--good)" : "var(--critical)" }}>
          {message.text}
        </div>
      )}

      <div style={{ marginTop: 18 }}>
        {stops.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Add a route and its stops to see the instalment prices.</div>
        ) : (
          ordered.length > 0 && (
            <InstalmentPriceTable
              terms={ordered.map((t) => t.term)}
              rows={stops.map((r) => ({
                key: r.id,
                name: `${r.name} (${r.riders} student${r.riders === 1 ? "" : "s"})`,
                prices: r.fee != null ? busTermAmounts(r.fee, ordered.length) : null,
                missing: "No fee set, so its students aren't billed",
              }))}
            />
          )
        )}
      </div>
    </div>
  );
}
