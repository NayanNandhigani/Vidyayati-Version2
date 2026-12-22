import { round2 } from "./fee-dues";

export type DiscountRow = { valueType: "PERCENT" | "FLAT"; value: number };

/** Total discount against a fee of `total`: percentages are of the full fee, and the sum never exceeds it. */
export function computeDiscountAmount(total: number, discounts: DiscountRow[]): number {
  const sum = discounts.reduce((s, d) => s + (d.valueType === "PERCENT" ? (total * d.value) / 100 : d.value), 0);
  return round2(Math.min(sum, total));
}

/** `current` is the discount the line already carries. */
export type DiscountLine = { amount: number; paid: number; current: number };

/**
 * Spreads a discount over one fee's terms, returning each term's share in
 * the same order.
 *
 * - A term already cleared by a payment keeps the discount it was cleared
 *   with, so a later change never reopens or re-credits it.
 * - The rest is shared between the uncleared terms in proportion to their
 *   amounts, and never exceeds what is still unpaid on a term.
 * - If the discount shrinks below what cleared terms already used (it was
 *   removed), the difference becomes owed again, latest term first.
 */
export function spreadDiscount(target: number, lines: DiscountLine[]): number[] {
  const cleared = lines.map((l) => l.paid > 0 && round2(l.paid + l.current) >= l.amount);
  const out = lines.map((l, i) => (cleared[i] ? l.current : 0));
  let left = round2(target - out.reduce((s, n) => s + n, 0));

  if (left < 0) {
    for (let i = lines.length - 1; i >= 0 && left < 0; i--) {
      const take = Math.min(out[i]!, -left);
      out[i] = round2(out[i]! - take);
      left = round2(left + take);
    }
    return out;
  }

  const room = lines.map((l, i) => (cleared[i] ? 0 : Math.max(0, round2(l.amount - l.paid))));
  // Share by amount; whatever a nearly paid term can't take goes round again.
  while (left > 0) {
    const open = lines.map((_, i) => i).filter((i) => round2(room[i]! - out[i]!) > 0);
    if (open.length === 0) break;
    const weight = open.reduce((s, i) => s + lines[i]!.amount, 0);
    const pot = left;
    let shared = 0;
    open.forEach((i, n) => {
      const share = n === open.length - 1 ? round2(pot - shared) : Math.min(round2(pot - shared), Math.round((pot * lines[i]!.amount) / weight));
      shared = round2(shared + share);
      const give = Math.min(share, round2(room[i]! - out[i]!));
      out[i] = round2(out[i]! + give);
      left = round2(left - give);
    });
  }
  return out;
}
