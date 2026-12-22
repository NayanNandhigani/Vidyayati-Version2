import type { ScopedDb } from "./tenant-db";
import { round2 } from "./fee-dues";
import { computeDiscountAmount, spreadDiscount } from "./fee-discounts";

// The delegates used here exist on both the scoped client and a
// transaction opened from it.
type FeeDb = Pick<ScopedDb, "feeInstalment" | "feeAdjustment" | "feeDiscount">;

/**
 * Brings a student's stored discount shares in line with their discounts
 * and payments. Call it after anything that changes a discount, a payment
 * or an instalment. Never changes a payment or an instalment's amount.
 */
export async function syncStudentDiscounts(sdb: FeeDb, studentId: string): Promise<void> {
  const [instalments, adjustments, discounts] = await Promise.all([
    sdb.feeInstalment.findMany({ where: { studentId }, include: { payments: true, feeStructure: true }, orderBy: [{ feeStructure: { dueDate: "asc" } }, { id: "asc" }] }),
    sdb.feeAdjustment.findMany({ where: { studentId }, include: { payments: true } }),
    sdb.feeDiscount.findMany({ where: { studentId } }),
  ]);
  const paidToward = (fee: { payments: { amount: unknown }[] }) => round2(fee.payments.reduce((s, p) => s + Number(p.amount), 0));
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
    const shares = spreadDiscount(target, rows.map((r) => ({ amount: Number(r.amount), paid: paidToward(r), current: Number(r.discountAmount) })));
    rows.forEach((r, i) => share.set(r.id, shares[i]!));
  }

  for (const fi of instalments) {
    const discountAmount = share.get(fi.id) ?? 0;
    if (discountAmount !== Number(fi.discountAmount)) await sdb.feeInstalment.update({ where: { id: fi.id }, data: { discountAmount } });
  }

  for (const a of adjustments) {
    const mine = discounts.filter((d) => d.feeAdjustmentId === a.id);
    const target = computeDiscountAmount(Number(a.amount), mine.map(toRow));
    const [discountAmount] = spreadDiscount(target, [{ amount: Number(a.amount), paid: paidToward(a), current: Number(a.discountAmount) }]);
    if (discountAmount !== Number(a.discountAmount)) await sdb.feeAdjustment.update({ where: { id: a.id }, data: { discountAmount } });
  }
}
