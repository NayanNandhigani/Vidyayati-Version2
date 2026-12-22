// What a student owes, line by line: plan terms (Tuition, Transport) and
// fees added to the student. There are no automatic late fines: a school adds
// a fine by hand like any other fee. Pure functions with no database
// access, shared by the Fees page, the student profile, the parent view and
// the payment action, so every screen shows the same figures. Safe to import
// from client components.

export type DueKind = "term" | "added";

export type Due = {
  /** "term:<instalment id>" or "added:<adjustment id>" */
  key: string;
  kind: DueKind;
  id: string;
  label: string;
  /** "Tuition", "Transport", or the added fee's own name. */
  head: string;
  /** Before any discount. */
  gross: number;
  discount: number;
  /** What is payable in total: gross less discount. */
  net: number;
  paid: number;
  outstanding: number;
  /** "YYYY-MM-DD" the line fell due (a term) or was added (an added fee). */
  date: string;
  overdue: boolean;
};

type Num = number | { toString(): string };
export type InstalmentInput = {
  id: string;
  amount: Num;
  discountAmount: Num;
  feeStructure: { head: string; term: string; dueDate: Date };
  payments: { amount: Num }[];
};
export type AdjustmentInput = { id: string; description: string; amount: Num; discountAmount: Num; addedOn: Date; payments: { amount: Num }[] };

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Splits `total` across terms in proportion to their weights, in whole
 * rupees. The last term takes the rounding remainder so the terms always
 * add up to exactly `total` (₹10,000 over three equal terms is
 * 3,333 + 3,333 + 3,334, not 3 × 3,333).
 */
export function splitProportionally(total: number, weights: number[]): number[] {
  const weightTotal = weights.reduce((s, w) => s + w, 0);
  if (weightTotal <= 0) return weights.map(() => 0);
  const lastWeighted = weights.reduce((last, w, i) => (w > 0 ? i : last), -1);
  let allocated = 0;
  return weights.map((w, i) => {
    if (w <= 0) return 0;
    if (i === lastWeighted) return total - allocated;
    const share = Math.round((total * w) / weightTotal);
    allocated += share;
    return share;
  });
}

/**
 * What each Transport term costs a student on a route. The route's fee is
 * for the whole year (Nayan, 2026-12-22), shared out over the class's
 * Transport terms, so every student on a route pays the same total however
 * many terms their class has. A route with no fee set (null) falls back to
 * the plan's own amounts.
 */
export function transportTermAmounts(routeFee: number | null, planAmounts: number[]): number[] {
  if (routeFee == null) return planAmounts;
  return splitProportionally(routeFee, planAmounts.some((a) => a > 0) ? planAmounts : planAmounts.map(() => 1));
}

const sum = (rows: { amount: Num }[]) => round2(rows.reduce((s, r) => s + Number(r.amount), 0));

/** Every line a student has been billed, oldest first. `today` decides what is overdue. Fully paid lines are included (outstanding 0). */
export function buildDues(instalments: InstalmentInput[], adjustments: AdjustmentInput[], today: Date): Due[] {
  const line = (amount: Num, discountAmount: Num, payments: { amount: Num }[]) => {
    const gross = Number(amount);
    const discount = Number(discountAmount);
    const net = Math.max(0, round2(gross - discount));
    const paid = sum(payments);
    return { gross, discount, net, paid, outstanding: Math.max(0, round2(net - paid)) };
  };
  const terms = instalments.map((fi): Due => {
    const { head, term, dueDate } = fi.feeStructure;
    const money = line(fi.amount, fi.discountAmount, fi.payments);
    return { key: `term:${fi.id}`, kind: "term", id: fi.id, label: `${head} · ${term}`, head, ...money, date: dueDate.toISOString().slice(0, 10), overdue: money.outstanding > 0 && dueDate < today };
  });
  const added = adjustments.map((a): Due => ({ key: `added:${a.id}`, kind: "added", id: a.id, label: a.description, head: a.description, ...line(a.amount, a.discountAmount, a.payments), date: a.addedOn.toISOString().slice(0, 10), overdue: false }));
  return [...terms, ...added].sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label, undefined, { numeric: true }));
}

export type DuesTotals = { total: number; paid: number; pending: number; discount: number; hasOverdue: boolean };

export function totalDues(dues: Due[]): DuesTotals {
  const add = (pick: (d: Due) => number) => round2(dues.reduce((s, d) => s + pick(d), 0));
  return {
    total: add((d) => d.net),
    paid: add((d) => d.paid),
    pending: add((d) => d.outstanding),
    discount: add((d) => d.discount),
    hasOverdue: dues.some((d) => d.overdue),
  };
}

export type PaymentLine = { key: string; amount: number };

/** Checks the lines staff ticked against what is owed. Returns the problem in plain words, or null when the payment can be recorded. */
export function checkPaymentLines(dues: Due[], lines: PaymentLine[]): string | null {
  if (lines.length === 0) return "Tick at least one fee this payment is for.";
  const byKey = new Map(dues.map((d) => [d.key, d]));
  const seen = new Set<string>();
  for (const line of lines) {
    const due = byKey.get(line.key);
    if (!due) return "One of the ticked fees has changed. Please check the list and try again.";
    if (seen.has(line.key)) return `${due.label} is listed twice.`;
    seen.add(line.key);
    if (!Number.isFinite(line.amount) || line.amount <= 0) return `Enter an amount more than ₹0 for ${due.label}.`;
    if (round2(line.amount) !== line.amount) return `${due.label}: use at most two decimal places.`;
    if (line.amount > due.outstanding) return `${due.label} has only ₹${due.outstanding.toLocaleString("en-IN")} outstanding.`;
  }
  return null;
}

/** What a recorded payment was for, e.g. "Tuition · Term 1" or "Lab breakage". */
export function paymentLabel(p: { feeInstalment: { feeStructure: { head: string; term: string } } | null; feeAdjustment: { description: string } | null }): string {
  if (p.feeInstalment) return `${p.feeInstalment.feeStructure.head} · ${p.feeInstalment.feeStructure.term}`;
  return p.feeAdjustment?.description ?? "Fee";
}
