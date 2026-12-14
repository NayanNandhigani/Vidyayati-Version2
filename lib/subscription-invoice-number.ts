// Display number for a subscription invoice. The table has no sequence
// column, so the number is built from the school code plus the last six
// characters of the invoice id: stable, unique enough to quote, no migration.
export function subscriptionInvoiceNumber(schoolCode: string, invoiceId: string): string {
  return `INV-${schoolCode}-${invoiceId.slice(-6).toUpperCase()}`;
}
