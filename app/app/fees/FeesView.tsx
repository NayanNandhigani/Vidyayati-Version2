"use client";

import { useState, useTransition } from "react";
import { formatIST } from "@/lib/ist";
import { toast } from "@/components/Toaster";
import { unwrap } from "@/lib/unwrap";
import { friendlyError } from "@/lib/friendly-error";
import type { DiscountKind, DiscountValueType } from "@prisma/client";
import type { Due, FineRule } from "@/lib/fee-dues";
import AddFeeModal from "./AddFeeModal";
import RecordPaymentForm from "./RecordPaymentForm";
import { addFeeDiscount, removeFeeAdjustment, removeFeeDiscount } from "./depth-actions";

type Discount = { id: string; kind: DiscountKind; valueType: DiscountValueType; value: number; target: string };
type Row = {
  id: string;
  name: string;
  /** Set when the student has left the school (still listed because fees are unpaid). */
  leftLabel: string | null;
  className: string;
  classId: string;
  total: number;
  paid: number;
  pending: number;
  status: "PAID" | "PENDING" | "OVERDUE" | "NONE";
  dues: Due[];
  recentPayments: { id: string; paidOn: string; method: string; amount: number; label: string }[];
  discounts: Discount[];
};

function toCsv(rows: Row[]): string {
  const escape = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["Student", "Class", "Left school", "Total", "Paid", "Pending", "Status"];
  const lines = [header.map(escape).join(",")];
  for (const r of rows) lines.push([r.name, r.className, r.leftLabel ?? "", r.total, r.paid, r.pending, r.status].map(escape).join(","));
  return lines.join("\r\n");
}

const STATUS_STYLE = {
  PAID: { bg: "var(--good-tint)", fg: "var(--good)", label: "Paid" },
  PENDING: { bg: "var(--warn-tint)", fg: "var(--warn)", label: "Pending" },
  OVERDUE: { bg: "#fff", fg: "var(--critical)", label: "Overdue" },
  NONE: { bg: "var(--line)", fg: "var(--muted)", label: "No dues" },
} as const;

function formatINR(n: number) {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

export default function FeesView({
  rows,
  canEdit,
  isAdmin,
  fineRule,
  showDiscounts,
  showGst,
  gstNumber,
  gstRatePercent,
}: {
  rows: Row[];
  canEdit: boolean;
  isAdmin: boolean;
  fineRule: FineRule;
  showDiscounts: boolean;
  showGst: boolean;
  gstNumber: string | null;
  gstRatePercent: number | null;
}) {
  // Storing the id (not the whole Row object) and deriving `selected` fresh
  // from the `rows` prop on every render means a server action that
  // changes this student's data (discounts, payments) shows up immediately
  // once Next re-fetches `rows` — no stale snapshot frozen at selection time.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const [, startTransition] = useTransition();
  const [discountTarget, setDiscountTarget] = useState("");
  const [discountKind, setDiscountKind] = useState<DiscountKind>("SCHOLARSHIP");
  const [discountType, setDiscountType] = useState<DiscountValueType>("PERCENT");
  const [discountValue, setDiscountValue] = useState("");
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [classFilter, setClassFilter] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  // The Add fee popup: closed, or open with a student already ticked.
  const [addFeeFor, setAddFeeFor] = useState<{ studentId: string | null } | null>(null);

  function select(id: string | null) {
    setSelectedId(id);
    setDiscountTarget("");
    setDiscountValue("");
    setDiscountError(null);
  }

  const added = selected?.dues.filter((d) => d.kind === "added") ?? [];
  // A discount can go on any fee that still has something to pay.
  const discountTargets = selected
    ? [
        ...["Tuition", "Transport"].filter((h) => selected.dues.some((d) => d.kind === "term" && d.head === h && d.outstanding > 0)).map((h) => ({ value: h, label: h })),
        ...added.filter((d) => d.outstanding > 0).map((d) => ({ value: d.key, label: d.label })),
      ]
    : [];

  function addDiscount() {
    if (!selected) return;
    if (!discountTarget) return setDiscountError("Choose which fee to reduce.");
    if (!(Number(discountValue) > 0)) return setDiscountError("Enter a discount more than 0.");
    setDiscountError(null);
    const studentId = selected.id;
    startTransition(async () => {
      try {
        unwrap(await addFeeDiscount(studentId, discountTarget, discountKind, discountType, Number(discountValue), ""));
        setDiscountValue("");
        setDiscountTarget("");
      } catch (e) {
        setDiscountError(friendlyError(e, "Could not add the discount. Please try again."));
      }
    });
  }

  function run(action: () => Promise<{ error?: string }>) {
    startTransition(async () => {
      try {
        unwrap(await action());
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  const classOptions = Array.from(new Map(rows.map((r) => [r.classId, r.className])).entries()).sort((a, b) => a[1].localeCompare(b[1]));
  const filteredRows = rows.filter((r) => (!classFilter || r.classId === classFilter) && (!pendingOnly || r.pending > 0));

  function exportCsv() {
    const blob = new Blob([toCsv(filteredRows)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = pendingOnly ? "pending-fees.csv" : "fees.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1.7fr 1fr", gap: 16, flex: 1, minHeight: 0 }}>
      <div className="card" style={{ padding: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 20px", borderBottom: "1px solid var(--line)", flexWrap: "wrap" }}>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} style={{ fontSize: 12, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--line)" }}>
            <option value="">All classes</option>
            {classOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--muted)", cursor: "pointer" }}>
            <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} />
            Pending only
          </label>
          <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--faint)" }}>
            {filteredRows.length} of {rows.length} students
          </span>
          <span onClick={exportCsv} style={{ fontSize: 12, fontWeight: 700, color: "var(--marigold-deep)", cursor: "pointer" }}>
            Export CSV ↓
          </span>
          {canEdit && (
            <button type="button" onClick={() => setAddFeeFor({ studentId: null })} style={{ fontSize: 12, fontWeight: 700, background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 6, padding: "6px 12px", cursor: "pointer" }}>
              + Add fee
            </button>
          )}
        </div>
        <div className="m-thead" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr 1fr", padding: "13px 20px", borderBottom: "1px solid var(--line)", fontSize: 10.5, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
          <div>Student</div>
          <div>Class</div>
          <div>Total</div>
          <div>Paid</div>
          <div>Pending</div>
          <div>Status</div>
        </div>
        <div style={{ overflowY: "auto" }}>
          {filteredRows.length === 0 && <div style={{ padding: 32, textAlign: "center", color: "var(--muted)" }}>No students found.</div>}
          {filteredRows.map((r) => {
            const style = STATUS_STYLE[r.status];
            const isSelected = selectedId === r.id;
            return (
              <div
                key={r.id}
                onClick={() => canEdit && select(r.id)}
                className="m-row" style={{
                  display: "grid",
                  gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr 1fr",
                  alignItems: "center",
                  padding: "12px 20px",
                  borderBottom: "1px solid var(--line)",
                  fontSize: 13,
                  cursor: canEdit ? "pointer" : "default",
                  boxShadow: isSelected ? "inset 3px 0 0 var(--marigold)" : undefined,
                  background: r.status === "OVERDUE" ? "var(--critical-tint)" : "transparent",
                }}
              >
                <div style={{ fontWeight: isSelected ? 700 : 600 }}>
                  {r.name}
                  {r.leftLabel && (
                    <span className="pill" title="Has left the school but still has unpaid fees" style={{ marginLeft: 6, background: "var(--paper)", color: "var(--muted)", border: "1px solid var(--line)", fontSize: 10, fontWeight: 600 }}>
                      Left · {r.leftLabel}
                    </span>
                  )}
                </div>
                <div style={{ color: "var(--muted)" }}>{r.className}</div>
                <div className="mono">{formatINR(r.total)}</div>
                <div className="mono" style={{ color: r.paid > 0 ? "var(--good)" : undefined }}>
                  {formatINR(r.paid)}
                </div>
                <div className="mono" style={{ color: r.pending > 0 ? style.fg : "var(--faint)", fontWeight: r.status === "OVERDUE" ? 700 : 400 }}>
                  {formatINR(r.pending)}
                </div>
                <div>
                  <span className="pill" style={{ background: style.bg, color: style.fg }}>
                    {style.label}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {canEdit && (
        <div className="card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16, position: "relative", overflowY: "auto" }}>
          {selected ? (
            <>
              <span onClick={() => select(null)} style={{ position: "absolute", top: 14, right: 14, width: 22, height: 22, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, color: "var(--muted)", cursor: "pointer" }}>
                ×
              </span>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 2 }}>Record a payment</div>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {selected.name} · {selected.className}
                  {selected.leftLabel ? ` · left school (${selected.leftLabel})` : ""} · {formatINR(selected.pending)} pending
                </div>
                {showGst && gstRatePercent != null && (
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                    Incl. GST @ {gstRatePercent}%{gstNumber && ` · GSTIN ${gstNumber}`} — tax component ≈ {formatINR((selected.pending * gstRatePercent) / (100 + gstRatePercent))}
                  </div>
                )}
              </div>

              <RecordPaymentForm key={selected.id} studentId={selected.id} dues={selected.dues} fineRule={fineRule} isAdmin={isAdmin} onDone={() => select(null)} />

              <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ fontSize: 11.5, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em" }}>Added fees</div>
                  {!selected.leftLabel && (
                    <button type="button" onClick={() => setAddFeeFor({ studentId: selected.id })} style={{ background: "none", border: "none", padding: 0, fontSize: 12, fontWeight: 700, color: "var(--marigold-deep)", cursor: "pointer" }}>
                      + Add fee
                    </button>
                  )}
                </div>
                {added.length === 0 && <div style={{ fontSize: 12.5, color: "var(--muted)" }}>None added.</div>}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {added.map((a) => (
                    <div key={a.key} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12 }}>
                      <span style={{ overflowWrap: "anywhere" }}>
                        {a.label} — {formatINR(a.gross)}
                      </span>
                      {a.paid > 0 ? (
                        <span style={{ color: "var(--good)", fontWeight: 600, whiteSpace: "nowrap" }}>{a.outstanding > 0 ? `${formatINR(a.paid)} paid` : "Paid"}</span>
                      ) : (
                        <button type="button" onClick={() => confirm(`Remove ${a.label} (${formatINR(a.gross)}) from ${selected.name}?`) && run(() => removeFeeAdjustment(a.id))} style={{ background: "none", border: "none", padding: 0, fontSize: 12, color: "var(--critical)", cursor: "pointer", fontWeight: 700 }}>
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {showDiscounts && (
                <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                  <div style={{ fontSize: 11.5, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>Discounts</div>
                  {selected.discounts.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 8 }}>
                      {selected.discounts.map((d) => (
                        <div key={d.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12 }}>
                          <span style={{ overflowWrap: "anywhere" }}>
                            {d.kind[0] + d.kind.slice(1).toLowerCase()} — {d.valueType === "PERCENT" ? `${d.value}%` : formatINR(d.value)} off {d.target}
                          </span>
                          <button type="button" onClick={() => run(() => removeFeeDiscount(d.id))} style={{ background: "none", border: "none", padding: 0, fontSize: 12, color: "var(--critical)", cursor: "pointer", fontWeight: 700 }}>
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {discountTargets.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: "var(--muted)" }}>Nothing left to pay, so there is no fee to reduce.</div>
                  ) : (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <select aria-label="Fee to reduce" value={discountTarget} onChange={(e) => setDiscountTarget(e.target.value)} style={{ fontSize: 11.5, padding: "4px 6px", maxWidth: 150 }}>
                        <option value="">Which fee?</option>
                        {discountTargets.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <select aria-label="Discount type" value={discountKind} onChange={(e) => setDiscountKind(e.target.value as DiscountKind)} style={{ fontSize: 11.5, padding: "4px 6px" }}>
                        <option value="SCHOLARSHIP">Scholarship</option>
                        <option value="SIBLING">Sibling</option>
                        <option value="OTHER">Other</option>
                      </select>
                      <select aria-label="Percent or rupees" value={discountType} onChange={(e) => setDiscountType(e.target.value as DiscountValueType)} style={{ fontSize: 11.5, padding: "4px 6px" }}>
                        <option value="PERCENT">%</option>
                        <option value="FLAT">₹ flat</option>
                      </select>
                      <input className="in" type="number" min={0} aria-label="Discount value" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} placeholder="Value" style={{ width: 70, fontSize: 11.5, padding: "4px 6px" }} />
                      <button type="button" onClick={addDiscount} style={{ fontSize: 11.5, fontWeight: 700, background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>
                        Add
                      </button>
                    </div>
                  )}
                  {discountError && <div role="alert" style={{ marginTop: 4, fontSize: 11.5, fontWeight: 600, color: "var(--critical)" }}>{discountError}</div>}
                </div>
              )}

              <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14, marginTop: 2 }}>
                <div style={{ fontSize: 11.5, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>Recent payments</div>
                {selected.recentPayments.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "var(--muted)" }}>No payments recorded yet.</div>
                ) : (
                  selected.recentPayments.map((p) => (
                    <div key={p.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12.5, marginBottom: 8 }}>
                      <span style={{ color: "var(--muted)" }}>
                        {formatIST(p.paidOn, { day: "2-digit", month: "short" })} · {p.label} · {p.method}
                      </span>
                      <span className="mono" style={{ fontWeight: 600 }}>
                        {formatINR(p.amount)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <div style={{ color: "var(--muted)", fontSize: 13.5, display: "flex", alignItems: "center", justifyContent: "center", flex: 1 }}>Select a student to record a payment.</div>
          )}
        </div>
      )}

      {addFeeFor && <AddFeeModal students={rows.filter((r) => r.leftLabel === null)} preselected={addFeeFor.studentId} onClose={() => setAddFeeFor(null)} />}
    </div>
  );
}
