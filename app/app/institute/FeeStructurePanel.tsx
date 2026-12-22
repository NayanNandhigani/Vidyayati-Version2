"use client";

import { toast } from "@/components/Toaster";
import { friendlyError } from "@/lib/friendly-error";
import { useState, useTransition } from "react";
import { setClassFeeDefault, saveFeeInstalmentPlan, type FeeInstalmentPlanTerm } from "./actions";
import { unwrap } from "@/lib/unwrap";
import { formatINR } from "@/lib/format";
import { splitProportionally, transportTermAmounts } from "@/lib/fee-dues";

type PlanRow = { head: string; term: string; amount: number; dueDate: string };
export type GradeFeeRow = { grade: string; sectionCount: number; actualFee: number | null; plan: PlanRow[]; busStudents: number };
export type RouteFee = { id: string; name: string; fee: number | null };

export default function FeeStructurePanel({ grades, routes }: { grades: GradeFeeRow[]; routes: RouteFee[] }) {
  return (
    <div>
      <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 2 }}>Fee Structure</div>
      <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 18 }}>
        Set each class's yearly Tuition fee, shared by every section, then its Tuition and Transport terms. A student's charged fee (and scholarship) is set on their profile. For any other fee, such as Exam or Hostel, use Add fee on the Fees page.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {grades.map((g) => (
          <GradeCard key={g.grade} gradeRow={g} routes={routes} />
        ))}
      </div>
    </div>
  );
}

function GradeCard({ gradeRow, routes }: { gradeRow: GradeFeeRow; routes: RouteFee[] }) {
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
      {gradeRow.busStudents > 0 && !gradeRow.plan.some((p) => p.head === "Transport") && (
        <div role="alert" style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: "var(--warn)" }}>
          {gradeRow.busStudents} student{gradeRow.busStudents === 1 ? " is" : "s are"} on a bus route but this class has no Transport terms, so their route fee isn&apos;t billed. Choose Transport below and add its terms.
        </div>
      )}
      <InstalmentPlanEditor grade={gradeRow.grade} initialPlan={gradeRow.plan} classFee={gradeRow.actualFee} routes={routes} />
    </div>
  );
}

function InstalmentPlanEditor({ grade, initialPlan, classFee, routes }: { grade: string; initialPlan: PlanRow[]; classFee: number | null; routes: RouteFee[] }) {
  const [pending, startTransition] = useTransition();
  const [head, setHead] = useState("Tuition");
  const [terms, setTerms] = useState<FeeInstalmentPlanTerm[]>(() => {
    const forHead = initialPlan.filter((p) => p.head === "Tuition");
    return forHead.length > 0 ? forHead.map(({ term, amount, dueDate }) => ({ term, amount, dueDate })) : [{ term: "Term 1", amount: 0, dueDate: "" }];
  });
  const [result, setResult] = useState<{ instalmentsCreated: number; instalmentsUpdated: number; instalmentsRemoved: number; flagged: { studentId: string; studentName: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  function switchHead(nextHead: string) {
    setHead(nextHead);
    const forHead = initialPlan.filter((p) => p.head === nextHead);
    setTerms(forHead.length > 0 ? forHead.map(({ term, amount, dueDate }) => ({ term, amount, dueDate })) : [{ term: "Term 1", amount: 0, dueDate: "" }]);
    setResult(null);
    setError(null);
  }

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
        const r = await saveFeeInstalmentPlan(grade, head, terms);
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
        <select
          value={head}
          onChange={(e) => switchHead(e.target.value)}
          style={{ fontSize: 11.5, padding: "4px 6px", borderRadius: 6, border: "1px solid var(--line)" }}
        >
          <option value="Tuition">Tuition</option>
          <option value="Transport">Transport</option>
        </select>
        <span style={{ flex: "1 1 260px", fontSize: 10.5, color: "var(--faint)" }}>
          {head === "Transport"
            ? "Billed to students on a bus route. Each route's yearly fee is split over these terms in proportion to the amounts; a route with no fee set is billed the amounts themselves."
            : "The class fee is split over these terms in proportion to the amounts."}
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

      <InstalmentPrices grade={grade} head={head} terms={terms} classFee={classFee} routes={routes} />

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

/**
 * What each instalment comes to in rupees, worked out from the terms as they
 * are typed with the same split that bills students (lib/fee-instalments.ts).
 */
function InstalmentPrices({ grade, head, terms, classFee, routes }: { grade: string; head: string; terms: FeeInstalmentPlanTerm[]; classFee: number | null; routes: RouteFee[] }) {
  // Billing order (due date, then name): the last term takes the rounding.
  const ordered = [...terms].sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999") || a.term.localeCompare(b.term));
  const weights = ordered.map((t) => t.amount);
  const isTransport = head === "Transport";
  const hint = (text: string) => <div style={{ marginTop: 10, fontSize: 11.5, color: "var(--muted)" }}>{text}</div>;

  if (ordered.length === 0) return null;
  if (!isTransport && classFee == null) return hint("Save the class fee above to see the price of each instalment.");
  if (isTransport && routes.length === 0) return hint("Add a bus route on the Transport page to see the price of each instalment.");
  if (weights.every((w) => w <= 0) && !(isTransport && routes.some((r) => r.fee != null))) return hint("Enter an amount for each term to see the price of each instalment.");

  const rows = isTransport
    ? routes.map((r) => ({ key: r.id, name: r.fee == null ? `${r.name} (no route fee set)` : r.name, prices: transportTermAmounts(r.fee, weights) }))
    : [{ key: "class", name: `Class ${grade}`, prices: splitProportionally(classFee ?? 0, weights) }];
  const cell = { padding: "6px 10px", textAlign: "right", whiteSpace: "nowrap" } as const;
  const nameCell = { padding: "6px 10px", textAlign: "left" } as const;

  return (
    <div style={{ marginTop: 10, overflowX: "auto", background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8 }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead>
          <tr style={{ color: "var(--muted)" }}>
            <th style={{ ...nameCell, fontWeight: 600 }}>Instalment price</th>
            {ordered.map((t, i) => (
              <th key={i} style={{ ...cell, fontWeight: 600 }}>
                {t.term || "Unnamed term"}
              </th>
            ))}
            <th style={{ ...cell, fontWeight: 600 }}>Year total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} style={{ borderTop: "1px solid var(--line)" }}>
              <td style={nameCell}>{r.name}</td>
              {r.prices.map((p, i) => (
                <td key={i} className="mono" style={{ ...cell, fontWeight: 700 }}>
                  {formatINR(p)}
                </td>
              ))}
              <td className="mono" style={cell}>
                {formatINR(r.prices.reduce((s, p) => s + p, 0))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!isTransport && <div style={{ padding: "0 10px 8px", fontSize: 10.5, color: "var(--faint)" }}>A student with their own charged fee has that fee split the same way.</div>}
    </div>
  );
}
