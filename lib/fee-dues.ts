// What a student owes, line by line: plan terms (Tuition, Transport), fees
// added to the student, and late fines. Pure functions with no database
// access, shared by the Fees page, the student profile, the parent view and
// the payment action, so every screen shows the same figures. Safe to import
// from client components.

export type FineRule = { perDay: number | null; graceDays: number | null };

export type DueKind = "term" | "fine" | "added";

export type Due = {
  /** "term:<instalment id>", "fine:<instalment id>" or "added:<adjustment id>" */
  key: string;
  kind: DueKind;
  id: string;
  label: string;
  /** "Tuition", "Transport", or the added fee's own name. */
  head: string;
  /** Before any discount or waiver. */
  gross: number;
  discount: number;
  waived: number;
  /** What is payable in total: gross less discount and waiver. */
  net: number;
  paid: number;
  outstanding: number;
  /** "YYYY-MM-DD" the line fell due (a term) or was added (an added fee). */
  date: string;
  overdue: boolean;
  /** Set on a fine that is still growing because its term isn't cleared. */
  growing: boolean;
};

type Num = number | { toString(): string };
export type InstalmentInput = {
  id: string;
  amount: Num;
  discountAmount: Num;
  settledOn: Date | null;
  lateFineAmount: Num;
  lateFineWaived: Num;
  feeStructure: { head: string; term: string; dueDate: Date };
  payments: { amount: Num; isLateFine: boolean }[];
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

/** Late fine on a term from its due date to `asOf` (both date-only values): a flat amount per day after the grace days. */
export function lateFineFor(dueDate: Date, asOf: Date, rule: FineRule): number {
  if (!rule.perDay) return 0;
  const days = Math.floor((asOf.getTime() - dueDate.getTime()) / 86_400_000) - (rule.graceDays ?? 0);
  return days > 0 ? round2(days * rule.perDay) : 0;
}

const sum = (rows: { amount: Num }[]) => round2(rows.reduce((s, r) => s + Number(r.amount), 0));

/** Every line a student has been billed, oldest first, with fines as of `asOf`. Fully settled lines are included (outstanding 0). */
export function buildDues(instalments: InstalmentInput[], adjustments: AdjustmentInput[], rule: FineRule, asOf: Date): Due[] {
  const terms: Due[] = [];
  const fines: Due[] = [];
  for (const fi of instalments) {
    const gross = Number(fi.amount);
    const discount = Number(fi.discountAmount);
    const net = Math.max(0, round2(gross - discount));
    const paid = sum(fi.payments.filter((p) => !p.isLateFine));
    const outstanding = Math.max(0, round2(net - paid));
    const date = fi.feeStructure.dueDate.toISOString().slice(0, 10);
    const label = `${fi.feeStructure.head} · ${fi.feeStructure.term}`;
    terms.push({ key: `term:${fi.id}`, kind: "term", id: fi.id, label, head: fi.feeStructure.head, gross, discount, waived: 0, net, paid, outstanding, date, overdue: outstanding > 0 && fi.feeStructure.dueDate < asOf, growing: false });

    // Once the term is cleared the fine is the figure fixed that day;
    // until then it grows with every day.
    const growing = outstanding > 0;
    const fine = growing ? lateFineFor(fi.feeStructure.dueDate, asOf, rule) : Number(fi.lateFineAmount);
    const finePaid = sum(fi.payments.filter((p) => p.isLateFine));
    const waived = Math.min(Number(fi.lateFineWaived), fine);
    if (fine > 0 || finePaid > 0) {
      // Money already taken as a fine always stays on the record, even if
      // the live figure is now lower.
      const fineNet = Math.max(finePaid, round2(fine - waived));
      fines.push({ key: `fine:${fi.id}`, kind: "fine", id: fi.id, label: `Late fine · ${label}`, head: "Late fine", gross: Math.max(fine, finePaid), discount: 0, waived, net: fineNet, paid: finePaid, outstanding: round2(fineNet - finePaid), date, overdue: false, growing });
    }
  }
  const added = adjustments.map((a): Due => {
    const gross = Number(a.amount);
    const discount = Number(a.discountAmount);
    const net = Math.max(0, round2(gross - discount));
    const paid = sum(a.payments);
    return { key: `added:${a.id}`, kind: "added", id: a.id, label: a.description, head: a.description, gross, discount, waived: 0, net, paid, outstanding: Math.max(0, round2(net - paid)), date: a.addedOn.toISOString().slice(0, 10), overdue: false, growing: false };
  });
  const byDate = (a: Due, b: Due) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label, undefined, { numeric: true });
  return [...[...terms, ...added].sort(byDate), ...fines.sort(byDate)];
}

export type DuesTotals = { total: number; paid: number; pending: number; discount: number; lateFine: number; hasOverdue: boolean };

export function totalDues(dues: Due[]): DuesTotals {
  const add = (pick: (d: Due) => number) => round2(dues.reduce((s, d) => s + pick(d), 0));
  return {
    total: add((d) => d.net),
    paid: add((d) => d.paid),
    pending: add((d) => d.outstanding),
    discount: add((d) => d.discount),
    lateFine: add((d) => (d.kind === "fine" ? d.outstanding : 0)),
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
    if (!due) return "One of the ticked fees has changed or isn't owed on that date. Please check the list and try again.";
    if (seen.has(line.key)) return `${due.label} is listed twice.`;
    seen.add(line.key);
    if (!Number.isFinite(line.amount) || line.amount <= 0) return `Enter an amount more than ₹0 for ${due.label}.`;
    if (round2(line.amount) !== line.amount) return `${due.label}: use at most two decimal places.`;
    if (line.amount > due.outstanding) return `${due.label} has only ₹${due.outstanding.toLocaleString("en-IN")} outstanding.`;
  }
  return null;
}

/** What a recorded payment was for, e.g. "Tuition · Term 1", "Late fine · Tuition · Term 1" or "Lab breakage". */
export function paymentLabel(p: { isLateFine: boolean; feeInstalment: { feeStructure: { head: string; term: string } } | null; feeAdjustment: { description: string } | null }): string {
  if (p.feeInstalment) {
    const term = `${p.feeInstalment.feeStructure.head} · ${p.feeInstalment.feeStructure.term}`;
    return p.isLateFine ? `Late fine · ${term}` : term;
  }
  return p.feeAdjustment?.description ?? "Fee";
}
