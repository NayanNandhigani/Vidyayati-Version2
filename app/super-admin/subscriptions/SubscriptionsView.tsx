"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatIST } from "@/lib/ist";
import { formatINR } from "@/lib/format";
import Modal from "@/components/Modal";
import RecordPaymentPanel from "./RecordPaymentPanel";
import NewInvoiceForm from "./NewInvoiceForm";

// Clicking a ledger row opens the Record payment popup for that invoice.
const OPEN_PAYMENT_EVENT = "vy:record-payment";

type Row = {
  invoiceId: string;
  schoolId: string;
  schoolName: string;
  billingPeriod: string;
  amount: number;
  paidAmount: number;
  status: string;
  dueDate: string;
  lastPaymentDate: string | null;
};

const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  PAID: { bg: "var(--good-tint)", fg: "var(--good)", label: "Paid" },
  PENDING_SOON: { bg: "var(--warn-tint)", fg: "var(--warn)", label: "Expiring soon" },
  OVERDUE: { bg: "var(--critical-tint)", fg: "var(--critical)", label: "Overdue" },
  PENDING: { bg: "var(--info-tint)", fg: "var(--info)", label: "Pending" },
};

function rowStatus(r: Row): keyof typeof STATUS_STYLE {
  if (r.status === "PAID") return "PAID";
  const overdue = new Date(r.dueDate) < new Date();
  if (overdue) return "OVERDUE";
  const daysLeft = Math.ceil((new Date(r.dueDate).getTime() - Date.now()) / 86400000);
  if (daysLeft <= 30) return "PENDING_SOON";
  return "PENDING";
}

const buttonStyle = { background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 16px", fontSize: 13.5, fontWeight: 600, color: "var(--ink)", cursor: "pointer" } as const;

/** "+ Create invoice" and "Record payment" buttons in the page header, each opening a popup (Nayan, 2026-12-15). */
export function SubscriptionsActions({
  schools,
  plans,
  rows,
  openNewInvoice,
  defaultSchoolId,
}: {
  schools: { id: string; name: string }[];
  plans: { id: string; name: string; price: number }[];
  rows: Row[];
  openNewInvoice?: boolean;
  defaultSchoolId?: string;
}) {
  const router = useRouter();
  const [invoiceOpen, setInvoiceOpen] = useState(!!openNewInvoice);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const unpaid = rows.filter((r) => r.status !== "PAID");
  const [paymentInvoiceId, setPaymentInvoiceId] = useState<string>("");

  useEffect(() => {
    const onOpen = (e: Event) => {
      setPaymentInvoiceId((e as CustomEvent<string>).detail);
      setPaymentOpen(true);
    };
    window.addEventListener(OPEN_PAYMENT_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PAYMENT_EVENT, onOpen);
  }, []);

  const closeInvoice = useCallback(() => {
    setInvoiceOpen(false);
    // Drop ?newInvoice=1 so a refresh doesn't open the popup again.
    if (openNewInvoice) router.replace("/super-admin/subscriptions");
  }, [openNewInvoice, router]);
  const closePayment = useCallback(() => setPaymentOpen(false), []);

  const selected = rows.find((r) => r.invoiceId === paymentInvoiceId);

  return (
    <div style={{ display: "flex", gap: 10 }}>
      <button type="button" onClick={() => setInvoiceOpen(true)} style={buttonStyle}>
        + Create invoice
      </button>
      <button
        type="button"
        onClick={() => {
          setPaymentInvoiceId(unpaid.find((r) => rowStatus(r) === "OVERDUE")?.invoiceId ?? unpaid[0]?.invoiceId ?? "");
          setPaymentOpen(true);
        }}
        style={{ ...buttonStyle, background: "var(--marigold)", border: "1px solid var(--marigold)", color: "#fff", fontWeight: 700 }}
      >
        Record payment
      </button>

      {invoiceOpen && (
        <Modal title="Create invoice" subtitle="Bill a school for its subscription." onClose={closeInvoice}>
          <NewInvoiceForm schools={schools} plans={plans} defaultSchoolId={defaultSchoolId} onClose={closeInvoice} />
        </Modal>
      )}

      {paymentOpen && (
        <Modal title="Record payment" subtitle="Apply a payment against an outstanding invoice." onClose={closePayment} width={480}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <label className="field">
              Invoice
              <select className="in" value={paymentInvoiceId} onChange={(e) => setPaymentInvoiceId(e.target.value)}>
                <option value="" disabled>
                  {unpaid.length === 0 ? "No unpaid invoices" : "Select an invoice"}
                </option>
                {/* Keep a paid invoice in the list when it was opened from its row, so its details still show. */}
                {(selected && selected.status === "PAID" ? [selected, ...unpaid] : unpaid).map((r) => (
                  <option key={r.invoiceId} value={r.invoiceId}>
                    {r.schoolName} · {r.billingPeriod} · {r.status === "PAID" ? "paid" : `${formatINR(Math.max(0, r.amount - r.paidAmount))} due`}
                  </option>
                ))}
              </select>
            </label>
            {selected ? (
              <RecordPaymentPanel
                key={selected.invoiceId}
                hideHeading
                invoice={{ id: selected.invoiceId, schoolName: selected.schoolName, billingPeriod: selected.billingPeriod, amount: selected.amount, dueDate: selected.dueDate, status: selected.status, paidAmount: selected.paidAmount }}
              />
            ) : (
              <div style={{ fontSize: 13, color: "var(--muted)", padding: "8px 0" }}>{unpaid.length === 0 ? "Every invoice is fully paid." : "Choose the invoice this payment is for."}</div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

export default function SubscriptionsView({ rows }: { rows: Row[] }) {
  return (
    <div className="card" style={{ padding: 22, display: "flex", flexDirection: "column", overflow: "hidden", flex: 1, minHeight: 0 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Subscription ledger</div>
        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{rows.length} invoices · click a row to record a payment</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "2.4fr 1fr 1.05fr 0.95fr 0.95fr 0.95fr 1fr", fontSize: 11, color: "var(--faint)", textTransform: "uppercase", letterSpacing: "0.04em", paddingBottom: 10, borderBottom: "1px solid var(--line)" }}>
        <div>School</div>
        <div>Amount</div>
        <div>Status</div>
        <div>Due date</div>
        <div>Last payment</div>
        <div>Paid</div>
        <div>Invoice</div>
      </div>
      <div style={{ overflowY: "auto", flex: 1 }}>
        {rows.length === 0 && <div style={{ padding: 32, textAlign: "center", color: "var(--muted)" }}>No invoices yet.</div>}
        {rows.map((r) => {
          const status = rowStatus(r);
          const style = STATUS_STYLE[status];
          const isOverdue = status === "OVERDUE";
          return (
            <div
              key={r.invoiceId}
              onClick={() => window.dispatchEvent(new CustomEvent(OPEN_PAYMENT_EVENT, { detail: r.invoiceId }))}
              style={{
                display: "grid",
                gridTemplateColumns: "2.4fr 1fr 1.05fr 0.95fr 0.95fr 0.95fr 1fr",
                alignItems: "center",
                padding: "12px 0",
                borderBottom: "1px solid var(--line)",
                fontSize: 13,
                cursor: "pointer",
                background: isOverdue ? "var(--critical-tint)" : "transparent",
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>{r.schoolName}</div>
                <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{r.billingPeriod}</div>
              </div>
              <div className="mono" style={{ color: isOverdue ? "var(--critical)" : undefined, fontWeight: isOverdue ? 600 : 400 }}>
                {formatINR(r.amount)}
              </div>
              <div>
                <span className="pill" style={{ background: style.bg, color: style.fg }}>
                  {style.label}
                </span>
              </div>
              <div className="mono" style={{ color: isOverdue ? "var(--critical)" : "var(--muted)", fontWeight: isOverdue ? 600 : 400 }}>
                {formatIST(r.dueDate, { day: "2-digit", month: "short", year: "numeric" })}
              </div>
              <div className="mono" style={{ color: "var(--muted)" }}>
                {r.lastPaymentDate ? formatIST(r.lastPaymentDate, { day: "2-digit", month: "short", year: "numeric" }) : "—"}
              </div>
              <div className="mono" style={{ color: "var(--muted)" }}>
                {formatINR(r.paidAmount)}
              </div>
              <div style={{ display: "flex", gap: 10, fontSize: 12, fontWeight: 600 }} onClick={(e) => e.stopPropagation()}>
                <a href={`/api/subscriptions/invoices/${r.invoiceId}/pdf`} style={{ color: "var(--marigold-deep)", textDecoration: "none" }}>
                  PDF ↓
                </a>
                <a href={`/api/subscriptions/invoices/${r.invoiceId}/pdf?view=1`} target="_blank" rel="noopener" style={{ color: "var(--marigold-deep)", textDecoration: "none" }}>
                  Print
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
