import { describe, expect, it } from "vitest";
import { buildDues, checkPaymentLines, lateFineFor, paymentLabel, splitProportionally, totalDues, type InstalmentInput } from "@/lib/fee-dues";
import { computeDiscountAmount, spreadDiscount } from "@/lib/fee-discounts";

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const rule = { perDay: 10, graceDays: 5 };
const term = (over: Partial<InstalmentInput> = {}): InstalmentInput => ({
  id: "t1",
  amount: 10000,
  discountAmount: 0,
  settledOn: null,
  lateFineAmount: 0,
  lateFineWaived: 0,
  feeStructure: { head: "Tuition", term: "Term 1", dueDate: day("2026-06-01") },
  payments: [],
  ...over,
});
const fineOf = (t: InstalmentInput, asOf: string, r = rule) => buildDues([t], [], r, day(asOf)).find((d) => d.kind === "fine");

describe("route fee per year", () => {
  it("costs the same for the year however many terms the class has", () => {
    for (const weights of [[1], [1, 1], [1, 1, 1], [5000, 3000, 4000, 1]]) {
      expect(splitProportionally(12000, weights).reduce((a, b) => a + b, 0)).toBe(12000);
    }
  });
});

describe("late fine", () => {
  it("starts after the grace days", () => {
    expect(lateFineFor(day("2026-06-01"), day("2026-06-06"), rule)).toBe(0);
    expect(lateFineFor(day("2026-06-01"), day("2026-06-07"), rule)).toBe(10);
  });
  it("grows while the term is unpaid and stays fixed once it is cleared", () => {
    expect(fineOf(term(), "2026-06-16")).toMatchObject({ outstanding: 100, growing: true });
    const cleared = term({ payments: [{ amount: 10000, isLateFine: false }], settledOn: day("2026-06-16"), lateFineAmount: 100 });
    expect(fineOf(cleared, "2026-12-01")).toMatchObject({ outstanding: 100, growing: false });
  });
  it("a term cleared with a discount's help stops the fine too", () => {
    const t = term({ discountAmount: 1000, payments: [{ amount: 9000, isLateFine: false }], settledOn: day("2026-06-16"), lateFineAmount: 100 });
    const dues = buildDues([t], [], rule, day("2026-12-01"));
    expect(dues[0]).toMatchObject({ kind: "term", net: 9000, outstanding: 0, overdue: false });
    expect(dues[1]).toMatchObject({ kind: "fine", outstanding: 100 });
  });
  it("is cleared by paying or waiving it, without touching the term", () => {
    const base = { settledOn: day("2026-06-16"), lateFineAmount: 100 };
    const paid = term({ ...base, payments: [{ amount: 10000, isLateFine: false }, { amount: 100, isLateFine: true }] });
    expect(totalDues(buildDues([paid], [], rule, day("2026-12-01")))).toMatchObject({ total: 10100, paid: 10100, pending: 0 });
    const waived = term({ ...base, lateFineWaived: 100, payments: [{ amount: 10000, isLateFine: false }] });
    expect(totalDues(buildDues([waived], [], rule, day("2026-12-01")))).toMatchObject({ total: 10000, pending: 0 });
  });
  it("a fine payment never counts toward the term", () => {
    const t = term({ payments: [{ amount: 50, isLateFine: true }] });
    expect(buildDues([t], [], rule, day("2026-06-16")).map((d) => d.outstanding)).toEqual([10000, 50]);
  });
});

describe("payment lines", () => {
  const dues = buildDues([term()], [{ id: "a1", description: "Exam fee", amount: 2000, discountAmount: 0, addedOn: day("2026-05-01"), payments: [] }], rule, day("2026-06-16"));
  it("accepts terms, added fees and fines together", () => {
    expect(checkPaymentLines(dues, [{ key: "term:t1", amount: 10000 }, { key: "added:a1", amount: 500 }, { key: "fine:t1", amount: 100 }])).toBeNull();
  });
  it("refuses nothing ticked, too much, zero, repeats and unknown lines", () => {
    expect(checkPaymentLines(dues, [])).toMatch(/Tick at least one/);
    expect(checkPaymentLines(dues, [{ key: "added:a1", amount: 2001 }])).toMatch(/only ₹2,000 outstanding/);
    expect(checkPaymentLines(dues, [{ key: "added:a1", amount: 0 }])).toMatch(/more than ₹0/);
    expect(checkPaymentLines(dues, [{ key: "added:a1", amount: NaN }])).toMatch(/more than ₹0/);
    expect(checkPaymentLines(dues, [{ key: "added:a1", amount: 1000 }, { key: "added:a1", amount: 1000 }])).toMatch(/listed twice/);
    expect(checkPaymentLines(dues, [{ key: "term:other", amount: 1 }])).toMatch(/isn't owed/);
  });
  it("names what a payment was for", () => {
    const feeInstalment = { feeStructure: { head: "Tuition", term: "Term 1" } };
    expect(paymentLabel({ isLateFine: false, feeInstalment, feeAdjustment: null })).toBe("Tuition · Term 1");
    expect(paymentLabel({ isLateFine: true, feeInstalment, feeAdjustment: null })).toBe("Late fine · Tuition · Term 1");
    expect(paymentLabel({ isLateFine: false, feeInstalment: null, feeAdjustment: { description: "Exam fee" } })).toBe("Exam fee");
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
