// Seller details printed on subscription invoice PDFs (lib/subscription-invoice-pdf.tsx).
// Only `name` is filled in. The rest are left empty until Nayan confirms the
// real business details; empty fields are simply not printed.
export const PLATFORM_BILLING_DETAILS = {
  name: "Vidya Yati",
  addressLines: [] as string[],
  email: "",
  phone: "",
  gstin: "",
};
