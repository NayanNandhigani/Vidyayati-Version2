// Pricing and billing section of the Super Admin onboarding form (Nayan,
// 2026-12-15). A school starts either on a 30-day free trial, or on a paid
// subscription priced per student per year x number of students. A paid
// school gets no trial: it starts ACTIVE, with a draft contract and its
// first invoice. Plain functions with no server imports so the form and
// tests can use them too.

export const FREE_TRIAL_DAYS = 30;

export const PRICING_MODES = ["TRIAL", "PAID"] as const;
export type PricingMode = (typeof PRICING_MODES)[number];

export const BILLING_CYCLES = [
  { value: "YEARLY", label: "Yearly", billsPerYear: 1, months: 12, noun: "year" },
  { value: "QUARTERLY", label: "Quarterly", billsPerYear: 4, months: 3, noun: "quarter" },
  { value: "MONTHLY", label: "Monthly", billsPerYear: 12, months: 1, noun: "month" },
] as const;
export type BillingCycleValue = (typeof BILLING_CYCLES)[number]["value"];

export function cycleInfo(cycle: string) {
  return BILLING_CYCLES.find((c) => c.value === cycle) ?? BILLING_CYCLES[0];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Yearly fee: price per student per year x number of students. */
export function annualTotal(pricePerStudent: number, studentCount: number): number {
  return round2(pricePerStudent * studentCount);
}

/** Amount on each bill: the yearly fee split evenly across the bills in a year. */
export function perBillAmount(annual: number, cycle: string): number {
  return round2(annual / cycleInfo(cycle).billsPerYear);
}

/** First billing period: from the contract start, one cycle long (ends the day before the next cycle starts). */
export function firstBillingPeriod(start: Date, cycle: string): { from: Date; to: Date } {
  const months = cycleInfo(cycle).months;
  // Next period starts on the same day N months later, or that month's last
  // day when it is shorter (31 Jan -> 28 Feb), so a period never spills over.
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + months;
  const daysInTarget = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const to = new Date(Date.UTC(y, m, Math.min(start.getUTCDate(), daysInTarget)));
  to.setUTCDate(to.getUTCDate() - 1);
  return { from: start, to };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(d: Date): string {
  return `${String(d.getUTCDate()).padStart(2, "0")} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Billing period text stored on the invoice, e.g. "01 Jun 2026 – 31 Aug 2026". */
export function billingPeriodLabel(period: { from: Date; to: Date }): string {
  return `${shortDate(period.from)} – ${shortDate(period.to)}`;
}

export type PricingData =
  | { mode: "TRIAL" }
  | {
      mode: "PAID";
      pricePerStudent: number;
      studentCount: number;
      billingCycle: BillingCycleValue;
      contractStart: Date;
      contractEnd: Date;
      firstInvoiceDue: Date;
      annualFee: number;
      firstInvoiceAmount: number;
      firstBillingPeriod: string;
    };

function parseDate(raw: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw) return null;
  return d;
}

export const MAX_PRICE_PER_STUDENT = 100000;
export const MAX_STUDENT_COUNT = 100000;

export function parsePricing(get: (k: string) => string): { data: PricingData; error?: undefined } | { error: string; data?: undefined } {
  const mode = get("pricingMode");
  if (mode === "TRIAL") return { data: { mode: "TRIAL" } };
  if (mode !== "PAID") return { error: "Choose a 30-day free trial or a paid subscription." };

  const priceRaw = get("pricePerStudent");
  if (!priceRaw) return { error: "Price per student is required for a paid subscription." };
  const pricePerStudent = Number(priceRaw);
  if (!Number.isFinite(pricePerStudent) || pricePerStudent <= 0 || pricePerStudent > MAX_PRICE_PER_STUDENT || round2(pricePerStudent) !== pricePerStudent) {
    return { error: "Price per student must be more than 0, with at most 2 decimal places." };
  }

  const countRaw = get("studentCount");
  if (!countRaw) return { error: "Number of students is required for a paid subscription." };
  const studentCount = Number(countRaw);
  if (!Number.isInteger(studentCount) || studentCount < 1 || studentCount > MAX_STUDENT_COUNT) return { error: "Number of students must be a whole number of 1 or more." };

  const cycle = get("billingCycle");
  if (!BILLING_CYCLES.some((c) => c.value === cycle)) return { error: "Choose a billing cycle." };
  const billingCycle = cycle as BillingCycleValue;

  const contractStart = parseDate(get("contractStart"));
  if (!contractStart) return { error: "Contract start date is required." };
  const contractEnd = parseDate(get("contractEnd"));
  if (!contractEnd) return { error: "Contract end date is required." };
  if (contractEnd <= contractStart) return { error: "Contract end date must be after the start date." };

  const firstInvoiceDue = parseDate(get("firstInvoiceDue"));
  if (!firstInvoiceDue) return { error: "First invoice due date is required." };

  const annualFee = annualTotal(pricePerStudent, studentCount);
  return {
    data: {
      mode: "PAID",
      pricePerStudent,
      studentCount,
      billingCycle,
      contractStart,
      contractEnd,
      firstInvoiceDue,
      annualFee,
      firstInvoiceAmount: perBillAmount(annualFee, billingCycle),
      firstBillingPeriod: billingPeriodLabel(firstBillingPeriod(contractStart, billingCycle)),
    },
  };
}
