import { describe, expect, it } from "vitest";
import { buildDues, checkPaymentLines, paymentLabel, splitProportionally, totalDues, transportTermAmounts, type InstalmentInput } from "@/lib/fee-dues";
import { computeDiscountAmount, spreadDiscount } from "@/lib/fee-discounts";

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const today = day("2026-06-16");
const term = (over: Partial<InstalmentInput> = {}): InstalmentInput => ({
  id: "t1",
  amount: 10000,
  discountAmount: 0,
  feeStructure: { head: "Tuition", term: "Term 1", dueDate: day("2026-06-01") },
  payments: [],
  ...over,
});

describe("route fee per year", () => {
  it("costs the same for the year however many terms the class has", () => {
    for (const weights of [[1], [1, 1], [1, 1, 1], [5000, 3000, 4000, 1]]) {
      expect(splitProportionally(12000, weights).reduce((a, b) => a + b, 0)).toBe(12000);
    }
  });
  it("splits the route fee by the plan, equally when the plan has no amounts, and uses the plan when the route has no fee", () => {
    expect(transportTermAmounts(12000, [1, 2])).toEqual([4000, 8000]);
    expect(transportTermAmounts(12000, [0, 0])).toEqual([6000, 6000]);
    expect(transportTermAmounts(null, [500, 700])).toEqual([500, 700]);
  });
});

describe("dues", () => {
  it("an overdue term never owes more than its own amount: there are no automatic fines", () => {
    expect(totalDues(buildDues([term()], [], day("2027-05-31")))).toMatchObject({ total: 10000, pending: 10000, hasOverdue: true });
  });
  it("a term paid at its discounted amount is cleared, however late", () => {
    const t = term({ discountAmount: 1000, payments: [{ amount: 9000 }] });
    expect(buildDues([t], [], day("2027-05-31"))).toMatchObject([{ net: 9000, outstanding: 0, overdue: false }]);
  });
  it("adds up what was waived across terms and added fees", () => {
    const exam = { id: "e1", description: "Exam fee", amount: 2000, discountAmount: 500, addedOn: day("2026-06-10"), payments: [] };
    expect(totalDues(buildDues([term({ discountAmount: 1000 })], [exam], today))).toMatchObject({ total: 10500, discount: 1500, pending: 10500 });
  });
  it("a fine added by hand is one more fee", () => {
    const fine = { id: "f1", description: "Fine", amount: 200, discountAmount: 0, addedOn: day("2026-06-10"), payments: [{ amount: 50 }] };
    expect(totalDues(buildDues([term()], [fine], today))).toMatchObject({ total: 10200, paid: 50, pending: 10150 });
  });
});

describe("payment lines", () => {
  const dues = buildDues([term()], [{ id: "a1", description: "Exam fee", amount: 2000, discountAmount: 0, addedOn: day("2026-05-01"), payments: [] }], today);
  it("accepts terms and added fees together", () => {
    expect(checkPaymentLines(dues, [{ key: "term:t1", amount: 10000 }, { key: "added:a1", amount: 500 }])).toBeNull();
  });
  it("refuses nothing ticked, too much, zero, repeats and unknown lines", () => {
    expect(checkPaymentLines(dues, [])).toMatch(/Tick at least one/);
    expect(checkPaymentLines(dues, [{ key: "added:a1", amount: 2001 }])).toMatch(/only ₹2,000 outstanding/);
    expect(checkPaymentLines(dues, [{ key: "added:a1", amount: 0 }])).toMatch(/more than ₹0/);
    expect(checkPaymentLines(dues, [{ key: "added:a1", amount: NaN }])).toMatch(/more than ₹0/);
    expect(checkPaymentLines(dues, [{ key: "added:a1", amount: 1000 }, { key: "added:a1", amount: 1000 }])).toMatch(/listed twice/);
    expect(checkPaymentLines(dues, [{ key: "term:other", amount: 1 }])).toMatch(/has changed/);
  });
  it("names what a payment was for", () => {
    const feeInstalment = { feeStructure: { head: "Tuition", term: "Term 1" } };
    expect(paymentLabel({ feeInstalment, feeAdjustment: null })).toBe("Tuition · Term 1");
    expect(paymentLabel({ feeInstalment: null, feeAdjustment: { description: "Exam fee" } })).toBe("Exam fee");
  });
});

describe("discounts", () => {
  const line = (amount: number, paid = 0, current = 0) => ({ amount, paid, current });
  it("percent and flat add up and never exceed the fee", () => {
    expect(computeDiscountAmount(50000, [{ valueType: "PERCENT", value: 10 }, { valueType: "FLAT", value: 500 }])).toBe(5500);
    expect(computeDiscountAmount(1000, [{ valueType: "FLAT", value: 5000 }])).toBe(1000);
  });
  it("spreads over unpaid terms and adds up exactly", () => {
    expect(spreadDiscount(5000, [line(16667), line(16667), line(16666)])).toEqual([1667, 1667, 1666]);
    expect(spreadDiscount(3000, [line(10000, 10000), line(10000), line(10000)])).toEqual([0, 1500, 1500]);
  });
  it("a nearly paid term takes only what it still owes; the rest moves on", () => {
    expect(spreadDiscount(3000, [line(10000, 9800), line(10000), line(10000)])).toEqual([200, 1400, 1400]);
  });
  it("is stable once terms are cleared at the reduced amount", () => {
    expect(spreadDiscount(3000, [line(10000, 9000, 1000), line(10000, 0, 1000), line(10000, 0, 1000)])).toEqual([1000, 1000, 1000]);
  });
  it("removing a discount makes cleared terms owe it again", () => {
    expect(spreadDiscount(0, [line(10000, 9000, 1000), line(10000, 0, 1000)])).toEqual([0, 0]);
  });
  it("never gives more than is left to pay", () => {
    expect(spreadDiscount(5000, [line(10000, 10000), line(10000, 8000)])).toEqual([0, 2000]);
  });
});
