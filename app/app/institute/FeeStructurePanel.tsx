"use client";

import { toast } from "@/components/Toaster";
import { friendlyError } from "@/lib/friendly-error";
import { useState, useTransition } from "react";
import { setClassFeeDefault, saveFeeInstalmentPlan, type FeeInstalmentPlanTerm } from "./actions";
import { unwrap } from "@/lib/unwrap";
import InstalmentPriceTable from "@/components/InstalmentPriceTable";
import { splitProportionally } from "@/lib/fee-dues";

type PlanRow = { term: string; amount: number; dueDate: string };
export type GradeFeeRow = { grade: string; sectionCount: number; actualFee: number | null; plan: PlanRow[] };

export default function FeeStructurePanel({ grades }: { grades: GradeFeeRow[] }) {
  return (
    <div>
      <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 2 }}>Fee Structure</div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 18 }}>
        Set each class's yearly Tuition fee, shared by every section, then its terms. A student's charged fee (and scholarship) is set on their profile. Bus fees are set in the Transport section. For any other fee, such as Exam or Hostel, use Add fee on the Fees page.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {grades.map((g) => (
          <GradeCard key={g.grade} gradeRow={g} />
        ))}
      </div>
    </div>
  );
}

function GradeCard({ gradeRow }: { gradeRow: GradeFeeRow }) {
  const [pending, startTransition] = useTransition();
  const [actualFee, setActualFee] = useState(gradeRow.actualFee != null ? String(gradeRow.actualFee) : "");
  const [saved, setSaved] = useState(false);

  function save() {
    const actual = Number(actualFee);
    if (!actualFee || Number.isNaN(actual) || actual < 0 || !Number.isInteger(actual)) return;
    startTransition(async () => {
      try {
        unwrap(await setClassFeeDefault(gradeRow.grade, actual));
        setSaved(true);
        setTimeout(() => setSaved(false), 1500);
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  return (
    <div style={{ background: "var(--paper)", borderRadius: 10, padding: 14 }}>
      <div className="m-row" style={{ display: "grid", gridTemplateColumns: "0.7fr 1fr auto", gap: 10, alignItems: "center" }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Class {gradeRow.grade}</div>
          <div style={{ fontSize: 10.5, color: "var(--faint)" }}>
            {gradeRow.sectionCount} section{gradeRow.sectionCount === 1 ? "" : "s"}
          </div>
        </div>
        <input className="in mono" type="number" min={0} step={1} value={actualFee} onChange={(e) => setActualFee(e.target.value)} placeholder="0" style={{ fontSize: 12.5 }} />
        <button
          type="button"
          onClick={save}
          disabled={pending}
          style={{ fontSize: 11.5, fontWeight: 700, background: saved ? "var(--good)" : "var(--marigold)", color: "#fff", border: "none", borderRadius: 6, padding: "7px 12px", cursor: pending ? "default" : "pointer" }}
        >
          {saved ? "Saved" : pending ? "Saving…" : "Save"}
        </button>
      </div>
      <InstalmentPlanEditor grade={gradeRow.grade} initialPlan={gradeRow.plan} classFee={gradeRow.actualFee} />
    </div>
  );
}

function InstalmentPlanEditor({ grade, initialPlan, classFee }: { grade: string; initialPlan: PlanRow[]; classFee: number | null }) {
  const [pending, startTransition] = useTransition();
  const [terms, setTerms] = useState<FeeInstalmentPlanTerm[]>(initialPlan.length > 0 ? initialPlan : [{ term: "Term 1", amount: 0, dueDate: "" }]);
  const [result, setResult] = useState<{ instalmentsCreated: number; instalmentsUpdated: number; instalmentsRemoved: number; flagged: { studentId: string; studentName: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function updateTerm(i: number, patch: Partial<FeeInstalmentPlanTerm>) {
    setTerms((prev) => prev.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));
  }

  function addTerm() {
    setTerms((prev) => [...prev, { term: `Term ${prev.length + 1}`, amount: 0, dueDate: "" }]);
  }

  function removeTerm(i: number) {
    setTerms((prev) => prev.filter((_, idx) => idx !== i));
  }

  function save() {
    setError(null);
    setResult(null);
    startTransition(async () => {
      try {
        const r = await saveFeeInstalmentPlan(grade, terms);
        if ("error" in r) setError(r.error);
        else setResult(r);
      } catch (e) {
        setError(friendlyError(e, "Could not save the instalment plan."));
      }
    });
  }

  return (
    <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)" }}>
      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
        <div style={{ fontSize: 11.5, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Instalment plan</div>
        <span style={{ flex: "1 1 260px", fontSize: 10.5, color: "var(--faint)" }}>
          The class fee is split over these terms in proportion to the amounts.
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {terms.map((t, i) => (
          <div key={i} className="m-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr auto", gap: 8 }}>
            <input className="in" value={t.term} onChange={(e) => updateTerm(i, { term: e.target.value })} placeholder="Term name" style={{ fontSize: 12 }} />
            <input className="in mono" type="number" min={0} step={1} value={t.amount || ""} onChange={(e) => updateTerm(i, { amount: Number(e.target.value) })} placeholder="Amount ₹" style={{ fontSize: 12 }} />
            <input className="in mono" type="date" value={t.dueDate} onChange={(e) => updateTerm(i, { dueDate: e.target.value })} style={{ fontSize: 12 }} />
            <span onClick={() => removeTerm(i)} style={{ color: "var(--critical)", cursor: "pointer", fontSize: 12, fontWeight: 700, alignSelf: "center" }}>
              Remove
            </span>
          </div>
        ))}
      </div>

      <TuitionPrices grade={grade} terms={terms} classFee={classFee} />

      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        <button type="button" onClick={addTerm} style={{ fontSize: 11.5, fontWeight: 700, background: "var(--card)", border: "1px solid var(--line)", borderRadius: 6, padding: "6px 10px", cursor: "pointer" }}>
          + Add term
        </button>
        <button
          type="button"
          onClick={save}
          disabled={pending}
          style={{ fontSize: 11.5, fontWeight: 700, background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 6, padding: "6px 12px", cursor: pending ? "default" : "pointer" }}
        >
          {pending ? "Saving & generating…" : "Save & generate instalments"}
        </button>
      </div>

      {error && <div style={{ marginTop: 8, fontSize: 12, color: "var(--critical)" }}>{error}</div>}
      {result && (
        <div style={{ marginTop: 8, fontSize: 12, color: "var(--good)" }}>
          {result.instalmentsCreated} instalment{result.instalmentsCreated === 1 ? "" : "s"} created, {result.instalmentsUpdated} updated
          {result.instalmentsRemoved > 0 && `, ${result.instalmentsRemoved} removed`}.
          {result.flagged.length > 0 && (
            <span style={{ color: "var(--warn)" }}>
              {" "}
              {result.flagged.length} student{result.flagged.length === 1 ? "" : "s"} skipped (already has payments against a changed amount): {result.flagged.map((f) => f.studentName).join(", ")}.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** What each Tuition instalment comes to, worked out from the terms as they are typed with the same split that bills students (lib/fee-instalments.ts). */
function TuitionPrices({ grade, terms, classFee }: { grade: string; terms: FeeInstalmentPlanTerm[]; classFee: number | null }) {
  // Billing order (due date, then name): the last term takes the rounding.
  const ordered = [...terms].sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || a.term.localeCompare(b.term));
  const hint = (text: string) => <div style={{ marginTop: 10, fontSize: 11.5, color: "var(--muted)" }}>{text}</div>;

  if (ordered.length === 0) return null;
  if (classFee == null) return hint("Save the class fee above to see the price of each instalment.");
  if (ordered.every((t) => t.amount <= 0)) return hint("Enter an amount for each term to see the price of each instalment.");
  return (
    <InstalmentPriceTable
      terms={ordered.map((t) => t.term)}
      rows={[{ key: "class", name: `Class ${grade}`, prices: splitProportionally(classFee, ordered.map((t) => t.amount)) }]}
      note="A student with their own charged fee has that fee split the same way."
    />
  );
}
