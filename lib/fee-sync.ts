import type { ScopedDb } from "./tenant-db";
import { lateFineFor, round2, type FineRule } from "./fee-dues";
import { computeDiscountAmount, spreadDiscount } from "./fee-discounts";
import { hasFeature } from "./feature-flags";

// The delegates used here exist on both the scoped client and a
// transaction opened from it.
type FeeDb = Pick<ScopedDb, "feeInstalment" | "feeAdjustment" | "feeDiscount">;

/** The school's late fine rule. No fine accrues while the discounts and late fee feature is off. */
export async function loadFineRule(sdb: Pick<ScopedDb, "school">, schoolId: string): Promise<FineRule> {
  const [enabled, school] = await Promise.all([
    hasFeature(schoolId, "fees.discountsAndFines"),
    sdb.school.findUnique({ where: { id: schoolId }, select: { feeLateFinePerDay: true, feeLateFineGraceDays: true } }),
  ]);
  return enabled ? { perDay: school?.feeLateFinePerDay != null ? Number(school.feeLateFinePerDay) : null, graceDays: school?.feeLateFineGraceDays ?? null } : { perDay: null, graceDays: null };
}

/**
 * Brings a student's stored discount shares and settled/late fine figures
 * in line with their discounts and payments. Call it after anything that
 * changes a discount, a payment or an instalment. `on` is the date the
 * change took effect (a payment's date received, otherwise today): a term
 * cleared by it has its late fine fixed as of that day.
 *
 * Never changes a payment or an instalment's amount.
 */
export async function syncStudentFees(sdb: FeeDb, studentId: string, rule: FineRule, on: Date): Promise<void> {
  const [instalments, adjustments, discounts] = await Promise.all([
    sdb.feeInstalment.findMany({ where: { studentId }, include: { payments: true, feeStructure: true }, orderBy: [{ feeStructure: { dueDate: "asc" } }, { id: "asc" }] }),
    sdb.feeAdjustment.findMany({ where: { studentId }, include: { payments: true } }),
    sdb.feeDiscount.findMany({ where: { studentId } }),
  ]);
  const paidOn = (fi: (typeof instalments)[number]) => round2(fi.payments.filter((p) => !p.isLateFine).reduce((s, p) => s + Number(p.amount), 0));
  const toRow = (d: (typeof discounts)[number]) => ({ valueType: d.valueType, value: Number(d.value) });

  // Discounts, one fee (head + academic year) at a time. A discount from
  // before it could name a fee counts as Tuition.
  const share = new Map<string, number>();
  const groups = new Map<string, typeof instalments>();
  for (const fi of instalments) {
    const key = `${fi.feeStructure.yearId}:${fi.feeStructure.head}`;
    groups.set(key, [...(groups.get(key) ?? []), fi]);
  }
  for (const rows of groups.values()) {
    const { yearId, head } = rows[0]!.feeStructure;
    const mine = discounts.filter((d) => !d.feeAdjustmentId && (d.head ?? "Tuition") === head && (d.yearId === null || d.yearId === yearId));
    const target = computeDiscountAmount(round2(rows.reduce((s, r) => s + Number(r.amount), 0)), mine.map(toRow));
    const shares = spreadDiscount(target, rows.map((r) => ({ amount: Number(r.amount), paid: paidOn(r), current: Number(r.discountAmount) })));
    rows.forEach((r, i) => share.set(r.id, shares[i]!));
  }

  for (const fi of instalments) {
    const discountAmount = share.get(fi.id) ?? 0;
    const settled = round2(paidOn(fi) + discountAmount) >= Number(fi.amount);
    const data: { discountAmount?: number; settledOn?: Date | null; lateFineAmount?: number } = {};
    if (discountAmount !== Number(fi.discountAmount)) data.discountAmount = discountAmount;
    if (settled && !fi.settledOn) {
      const last = fi.payments.filter((p) => !p.isLateFine).reduce<Date | null>((m, p) => (!m || p.paidOn > m ? p.paidOn : m), null);
      // Cleared by payments alone: the day of the last one. Cleared with a
      // discount's help: the day of this change, if that is later.
      const settledOn = last && (discountAmount === 0 || last > on) ? last : on;
      data.settledOn = settledOn;
      data.lateFineAmount = lateFineFor(fi.feeStructure.dueDate, settledOn, rule);
    } else if (!settled && fi.settledOn) {
      data.settledOn = null;
      data.lateFineAmount = 0;
    }
    if (Object.keys(data).length > 0) await sdb.feeInstalment.update({ where: { id: fi.id }, data });
  }

  for (const a of adjustments) {
    const mine = discounts.filter((d) => d.feeAdjustmentId === a.id);
    const target = computeDiscountAmount(Number(a.amount), mine.map(toRow));
    const paid = round2(a.payments.reduce((s, p) => s + Number(p.amount), 0));
    const [discountAmount] = spreadDiscount(target, [{ amount: Number(a.amount), paid, current: Number(a.discountAmount) }]);
    if (discountAmount !== Number(a.discountAmount)) await sdb.feeAdjustment.update({ where: { id: a.id }, data: { discountAmount } });
  }
}
