import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { formatIST } from "@/lib/ist";
import { PLATFORM_BILLING_DETAILS } from "@/lib/platform-billing-details";

// Colours copied from app/globals.css (PDF styles can't read CSS variables),
// same as lib/certificate-pdf.tsx.
const INK = "#17223b";
const INK2 = "#22315a";
const MUTED = "#667085";
const MARIGOLD = "#e08a2c";
const LINE = "#e5e8ee";
const PAPER = "#f7f8fa";
const GOOD = "#1f7a4d";

const styles = StyleSheet.create({
  page: { padding: 44, fontSize: 10, color: INK2, fontFamily: "Helvetica" },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brand: { fontSize: 18, fontFamily: "Helvetica-Bold", color: INK },
  small: { fontSize: 9, color: MUTED, marginTop: 2 },
  docTitle: { fontSize: 16, fontFamily: "Helvetica-Bold", color: INK, textAlign: "right" },
  status: { fontSize: 10, fontFamily: "Helvetica-Bold", textAlign: "right", marginTop: 4 },
  divider: { height: 2, backgroundColor: MARIGOLD, marginTop: 14, marginBottom: 16 },
  twoCol: { flexDirection: "row", justifyContent: "space-between", marginBottom: 18 },
  label: { fontSize: 8, color: MUTED, textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 4 },
  strong: { fontSize: 11, fontFamily: "Helvetica-Bold", color: INK },
  metaRow: { flexDirection: "row", justifyContent: "flex-end", marginBottom: 2 },
  metaKey: { width: 90, color: MUTED, textAlign: "right", marginRight: 8 },
  metaVal: { width: 110, textAlign: "right" },
  table: { borderWidth: 1, borderColor: LINE, borderRadius: 4 },
  th: { flexDirection: "row", backgroundColor: PAPER, borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 6, paddingHorizontal: 8 },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LINE, paddingVertical: 6, paddingHorizontal: 8 },
  thText: { fontSize: 8, color: MUTED, fontFamily: "Helvetica-Bold", textTransform: "uppercase" },
  totals: { marginTop: 10, alignSelf: "flex-end", width: 230 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  balanceRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, borderTopWidth: 1, borderTopColor: INK, marginTop: 3 },
  section: { fontSize: 11, fontFamily: "Helvetica-Bold", color: INK, marginTop: 22, marginBottom: 8 },
  footer: { position: "absolute", bottom: 30, left: 44, right: 44, fontSize: 8, color: MUTED, textAlign: "center" },
});

// react-pdf's built-in Helvetica has no ₹ glyph, so amounts print as "Rs."
// with Indian digit grouping.
const INR = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rs = (n: number) => `Rs. ${INR.format(n)}`;
const day = (d: Date) => formatIST(d, { day: "2-digit", month: "short", year: "numeric" });

export type InvoicePdfData = {
  invoiceNumber: string;
  createdAt: Date;
  dueDate: Date;
  billingPeriod: string;
  planName: string | null;
  amount: number;
  school: { name: string; code: string; addressLines: string[]; email: string | null; phone: string | null };
  payments: { paidOn: Date; amount: number; method: string; referenceNo: string | null }[];
};

export function SubscriptionInvoiceDocument(data: InvoicePdfData) {
  const seller = PLATFORM_BILLING_DETAILS;
  const paid = data.payments.reduce((s, p) => s + p.amount, 0);
  const balance = Math.max(0, data.amount - paid);
  const isPaid = balance <= 0;
  const statusText = isPaid ? "PAID" : paid > 0 ? "PARTLY PAID" : "UNPAID";

  return (
    <Document title={`Invoice ${data.invoiceNumber}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>{seller.name}</Text>
            {seller.addressLines.map((l) => (
              <Text key={l} style={styles.small}>{l}</Text>
            ))}
            {seller.email ? <Text style={styles.small}>{seller.email}</Text> : null}
            {seller.phone ? <Text style={styles.small}>{seller.phone}</Text> : null}
            {seller.gstin ? <Text style={styles.small}>GSTIN: {seller.gstin}</Text> : null}
          </View>
          <View>
            <Text style={styles.docTitle}>{isPaid ? "INVOICE / RECEIPT" : "INVOICE"}</Text>
            <Text style={[styles.status, { color: isPaid ? GOOD : MARIGOLD }]}>{statusText}</Text>
          </View>
        </View>
        <View style={styles.divider} />

        <View style={styles.twoCol}>
          <View style={{ width: "50%" }}>
            <Text style={styles.label}>Billed to</Text>
            <Text style={styles.strong}>{data.school.name}</Text>
            <Text style={styles.small}>School code: {data.school.code}</Text>
            {data.school.addressLines.map((l) => (
              <Text key={l} style={styles.small}>{l}</Text>
            ))}
            {data.school.email ? <Text style={styles.small}>{data.school.email}</Text> : null}
            {data.school.phone ? <Text style={styles.small}>{data.school.phone}</Text> : null}
          </View>
          <View>
            <View style={styles.metaRow}><Text style={styles.metaKey}>Invoice no.</Text><Text style={styles.metaVal}>{data.invoiceNumber}</Text></View>
            <View style={styles.metaRow}><Text style={styles.metaKey}>Invoice date</Text><Text style={styles.metaVal}>{day(data.createdAt)}</Text></View>
            <View style={styles.metaRow}><Text style={styles.metaKey}>Due date</Text><Text style={styles.metaVal}>{day(data.dueDate)}</Text></View>
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.th}>
            <Text style={[styles.thText, { flex: 3 }]}>Description</Text>
            <Text style={[styles.thText, { flex: 1 }]}>Period</Text>
            <Text style={[styles.thText, { flex: 1.3, textAlign: "right" }]}>Amount</Text>
          </View>
          <View style={[styles.tr, { borderBottomWidth: 0 }]}>
            <Text style={{ flex: 3 }}>Vidya Yati subscription{data.planName ? ` — ${data.planName} plan` : ""}</Text>
            <Text style={{ flex: 1 }}>{data.billingPeriod}</Text>
            <Text style={{ flex: 1.3, textAlign: "right" }}>{rs(data.amount)}</Text>
          </View>
        </View>

        <View style={styles.totals}>
          <View style={styles.totalRow}><Text>Invoice total</Text><Text>{rs(data.amount)}</Text></View>
          <View style={styles.totalRow}><Text>Amount paid</Text><Text>{rs(paid)}</Text></View>
          <View style={styles.balanceRow}>
            <Text style={styles.strong}>Balance due</Text>
            <Text style={styles.strong}>{rs(balance)}</Text>
          </View>
        </View>

        {data.payments.length > 0 && (
          <>
            <Text style={styles.section}>Payments received</Text>
            <View style={styles.table}>
              <View style={styles.th}>
                <Text style={[styles.thText, { flex: 1.2 }]}>Date</Text>
                <Text style={[styles.thText, { flex: 1.3 }]}>Method</Text>
                <Text style={[styles.thText, { flex: 2 }]}>Reference / UTR</Text>
                <Text style={[styles.thText, { flex: 1.3, textAlign: "right" }]}>Amount</Text>
              </View>
              {data.payments.map((p, i) => (
                <View key={i} style={[styles.tr, i === data.payments.length - 1 ? { borderBottomWidth: 0 } : {}]}>
                  <Text style={{ flex: 1.2 }}>{day(p.paidOn)}</Text>
                  <Text style={{ flex: 1.3 }}>{p.method}</Text>
                  <Text style={{ flex: 2 }}>{p.referenceNo ?? "—"}</Text>
                  <Text style={{ flex: 1.3, textAlign: "right" }}>{rs(p.amount)}</Text>
                </View>
              ))}
            </View>
          </>
        )}

        <Text style={styles.footer}>This is a computer-generated document and does not need a signature.</Text>
      </Page>
    </Document>
  );
}
