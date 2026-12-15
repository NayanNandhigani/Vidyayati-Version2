import { describe, it, expect } from "vitest";
import { parsePricing, annualTotal, perBillAmount, firstBillingPeriod, billingPeriodLabel } from "@/lib/subscription-pricing";
import { buildContractTemplate } from "@/lib/contract-template";
import { isHeadingLine } from "@/lib/contract-pdf";

function getter(values: Record<string, string>) {
  return (k: string) => (values[k] ?? "").trim();
}

const PAID = {
  pricingMode: "PAID",
  pricePerStudent: "600",
  studentCount: "850",
  billingCycle: "QUARTERLY",
  contractStart: "2026-06-01",
  contractEnd: "2027-05-31",
  firstInvoiceDue: "2026-06-15",
};

describe("subscription pricing", () => {
  it("free trial needs no other fields", () => {
    expect(parsePricing(getter({ pricingMode: "TRIAL" }))).toEqual({ data: { mode: "TRIAL" } });
  });

  it("requires a choice of trial or paid", () => {
    expect(parsePricing(getter({})).error).toMatch(/free trial or a paid/);
  });

  it("prices per student x number of students and splits by billing cycle", () => {
    const r = parsePricing(getter(PAID));
    expect(r.error).toBeUndefined();
    if (r.data?.mode !== "PAID") throw new Error("expected paid");
    expect(r.data.annualFee).toBe(510000);
    expect(r.data.firstInvoiceAmount).toBe(127500);
    expect(r.data.firstBillingPeriod).toBe("01 Jun 2026 – 31 Aug 2026");
  });

  it("rejects missing or bad paid fields", () => {
    expect(parsePricing(getter({ ...PAID, pricePerStudent: "" })).error).toMatch(/Price per student/);
    expect(parsePricing(getter({ ...PAID, pricePerStudent: "0" })).error).toMatch(/Price per student/);
    expect(parsePricing(getter({ ...PAID, studentCount: "12.5" })).error).toMatch(/Number of students/);
    expect(parsePricing(getter({ ...PAID, billingCycle: "WEEKLY" })).error).toMatch(/billing cycle/);
    expect(parsePricing(getter({ ...PAID, contractEnd: "2026-05-01" })).error).toMatch(/after the start/);
    expect(parsePricing(getter({ ...PAID, firstInvoiceDue: "" })).error).toMatch(/due date/);
  });

  it("helpers", () => {
    expect(annualTotal(499.5, 3)).toBe(1498.5);
    expect(perBillAmount(1000, "MONTHLY")).toBe(83.33);
    expect(perBillAmount(1000, "YEARLY")).toBe(1000);
    expect(billingPeriodLabel(firstBillingPeriod(new Date(Date.UTC(2026, 5, 1)), "YEARLY"))).toBe("01 Jun 2026 – 31 May 2027");
    expect(billingPeriodLabel(firstBillingPeriod(new Date(Date.UTC(2026, 0, 31)), "MONTHLY"))).toBe("31 Jan 2026 – 27 Feb 2026");
  });
});

describe("contract template", () => {
  const body = buildContractTemplate({
    schoolName: "Riverdale Public School",
    billingCycle: "QUARTERLY",
    annualFee: 510000,
    pricePerStudent: 600,
    studentCount: 850,
    startDate: new Date(Date.UTC(2026, 5, 1)),
    endDate: new Date(Date.UTC(2027, 4, 31)),
    board: "CBSE",
    principalName: "Sunita Rao",
  });

  it("fills in the per-student price, count, total and instalments", () => {
    expect(body).toContain("Rs. 600.00 per student per year");
    expect(body).toContain("850 students");
    expect(body).toContain("Rs. 5,10,000.00 per year");
    expect(body).toContain("4 equal instalments of Rs. 1,27,500.00 per quarter");
    expect(body).toContain("STUDENT COUNT AND ADJUSTMENTS");
    expect(body).toContain("Digital Personal Data Protection Act, 2023");
  });

  it("marks the numbered section titles as headings in the PDF", () => {
    expect(isHeadingLine("1. DEFINITIONS")).toBe(true);
    expect(isHeadingLine("SCHEDULE A — COMMERCIAL TERMS")).toBe(true);
    expect(isHeadingLine("1.1 \"Platform\" means the Vidya Yati school management software")).toBe(false);
  });

  it("still works with a flat fee from the Contracts page", () => {
    const flat = buildContractTemplate({ schoolName: "X", billingCycle: "YEARLY", annualFee: 100000, startDate: new Date(), endDate: new Date() });
    expect(flat).toContain("Rs. 1,00,000.00 per year");
    expect(flat).not.toContain("Contracted Student Count");
  });
});
