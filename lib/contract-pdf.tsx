import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { formatIST } from "@/lib/ist";
import { PLATFORM_BILLING_DETAILS } from "@/lib/platform-billing-details";

// Printable PDF of a school subscription contract (Nayan, 2026-12-15).
// Same look as lib/subscription-invoice-pdf.tsx. The body is the contract's
// saved terms text; lines that look like headings ("1. DEFINITIONS",
// "SCHEDULE A ...") print in bold.

const INK = "#17223b";
const INK2 = "#22315a";
const MUTED = "#667085";
const MARIGOLD = "#e08a2c";
const LINE = "#e5e8ee";
const PAPER = "#f7f8fa";

const styles = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 60, paddingHorizontal: 50, fontSize: 9.5, color: INK2, fontFamily: "Helvetica", lineHeight: 1.45 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brand: { fontSize: 18, fontFamily: "Helvetica-Bold", color: INK },
  small: { fontSize: 8.5, color: MUTED, marginTop: 1 },
  docTitle: { fontSize: 13, fontFamily: "Helvetica-Bold", color: INK, textAlign: "right" },
  status: { fontSize: 9, fontFamily: "Helvetica-Bold", textAlign: "right", marginTop: 3, color: MARIGOLD },
  divider: { height: 2, backgroundColor: MARIGOLD, marginTop: 12, marginBottom: 14 },
  summary: { borderWidth: 1, borderColor: LINE, borderRadius: 4, backgroundColor: PAPER, padding: 10, marginBottom: 16, flexDirection: "row", flexWrap: "wrap" },
  summaryCell: { width: "50%", marginBottom: 5 },
  label: { fontSize: 7.5, color: MUTED, textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 1 },
  value: { fontSize: 9.5, fontFamily: "Helvetica-Bold", color: INK },
  title: { fontSize: 12, fontFamily: "Helvetica-Bold", color: INK, textAlign: "center", marginBottom: 10 },
  heading: { fontSize: 10, fontFamily: "Helvetica-Bold", color: INK, marginTop: 9, marginBottom: 3 },
  para: { marginBottom: 3, textAlign: "justify" },
  signRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 34 },
  signBox: { width: "45%" },
  signLine: { borderTopWidth: 1, borderTopColor: INK, marginTop: 40, paddingTop: 4 },
  footer: { position: "absolute", bottom: 26, left: 50, right: 50, textAlign: "center", fontSize: 7.5, color: MUTED },
});

const INR = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rs = (n: number) => `Rs. ${INR.format(n)}`;
const day = (d: Date) => formatIST(d, { day: "2-digit", month: "long", year: "numeric" });
const CYCLE: Record<string, string> = { MONTHLY: "Monthly", QUARTERLY: "Quarterly", YEARLY: "Yearly", NONE: "One-time" };

export type ContractPdfData = {
  contractNumber: string;
  status: string;
  billingCycle: string;
  annualFee: number;
  pricePerStudent: number | null;
  studentCount: number | null;
  startDate: Date;
  endDate: Date;
  termsBody: string;
  signatoryName: string | null;
  signatoryTitle: string | null;
  signedDate: Date | null;
  school: { name: string; code: string; addressLines: string[] };
};

/** A heading line: "1. DEFINITIONS", "SCHEDULE A — ...", "SCHOOL SUBSCRIPTION AGREEMENT", "BETWEEN". */
export function isHeadingLine(line: string): boolean {
  const t = line.trim();
  if (!t || t.length > 90) return false;
  const letters = t.replace(/[^A-Za-z]/g, "");
  return letters.length >= 3 && letters === letters.toUpperCase();
}

export function ContractDocument(data: ContractPdfData) {
  const seller = PLATFORM_BILLING_DETAILS;
  const lines = data.termsBody.replace(/\r\n/g, "\n").split("\n");
  const firstNonEmpty = lines.findIndex((l) => l.trim());
  const statusLabel = data.status[0] + data.status.slice(1).toLowerCase();

  return (
    <Document title={`Contract ${data.contractNumber}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header} fixed>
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
            <Text style={styles.docTitle}>School Subscription Agreement</Text>
            <Text style={[styles.small, { textAlign: "right" }]}>{data.contractNumber}</Text>
            <Text style={styles.status}>{statusLabel.toUpperCase()}</Text>
          </View>
        </View>
        <View style={styles.divider} fixed />

        <View style={styles.summary}>
          <View style={styles.summaryCell}>
            <Text style={styles.label}>School</Text>
            <Text style={styles.value}>{data.school.name}</Text>
            <Text style={styles.small}>School code: {data.school.code}</Text>
            {data.school.addressLines.map((l) => (
              <Text key={l} style={styles.small}>{l}</Text>
            ))}
          </View>
          <View style={styles.summaryCell}>
            <Text style={styles.label}>Term</Text>
            <Text style={styles.value}>
              {day(data.startDate)} to {day(data.endDate)}
            </Text>
          </View>
          {data.pricePerStudent != null && data.studentCount != null ? (
            <View style={styles.summaryCell}>
              <Text style={styles.label}>Pricing</Text>
              <Text style={styles.value}>
                {rs(data.pricePerStudent)} x {data.studentCount.toLocaleString("en-IN")} students per year
              </Text>
            </View>
          ) : null}
          <View style={styles.summaryCell}>
            <Text style={styles.label}>Annual fee (excl. GST)</Text>
            <Text style={styles.value}>
              {rs(data.annualFee)} · billed {(CYCLE[data.billingCycle] ?? data.billingCycle).toLowerCase()}
            </Text>
          </View>
        </View>

        {lines.map((line, i) => {
          const t = line.trim();
          if (!t) return null;
          if (i === firstNonEmpty) return <Text key={i} style={styles.title}>{t}</Text>;
          if (isHeadingLine(t)) return <Text key={i} style={styles.heading} minPresenceAhead={30}>{t}</Text>;
          return <Text key={i} style={styles.para}>{t}</Text>;
        })}

        <View style={styles.signRow} wrap={false}>
          <View style={styles.signBox}>
            <Text style={styles.label}>For and on behalf of the School</Text>
            <View style={styles.signLine}>
              <Text style={styles.small}>Name: {data.signatoryName ?? "______________________"}</Text>
              <Text style={styles.small}>Designation: {data.signatoryTitle ?? "______________________"}</Text>
              <Text style={styles.small}>Date: {data.signedDate ? day(data.signedDate) : "______________________"}</Text>
              <Text style={styles.small}>School seal:</Text>
            </View>
          </View>
          <View style={styles.signBox}>
            <Text style={styles.label}>For and on behalf of {seller.name}</Text>
            <View style={styles.signLine}>
              <Text style={styles.small}>Name: ______________________</Text>
              <Text style={styles.small}>Designation: Authorised Signatory</Text>
              <Text style={styles.small}>Date: ______________________</Text>
            </View>
          </View>
        </View>

        <View style={styles.signRow} wrap={false}>
          <View style={styles.signBox}>
            <Text style={styles.label}>Witness 1</Text>
            <View style={styles.signLine}>
              <Text style={styles.small}>Name and address:</Text>
            </View>
          </View>
          <View style={styles.signBox}>
            <Text style={styles.label}>Witness 2</Text>
            <View style={styles.signLine}>
              <Text style={styles.small}>Name and address:</Text>
            </View>
          </View>
        </View>

        <Text style={styles.footer} fixed>
          {data.contractNumber} · {data.school.name} · Initials of both parties: ________ ________
        </Text>
      </Page>
    </Document>
  );
}
