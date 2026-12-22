import { FEE_STATUS_STYLE } from "@/lib/academic";
import { formatINR } from "@/lib/format";
import { formatIST } from "@/lib/ist";
import type { Due } from "@/lib/fee-dues";

/** A student's fees line by line (terms, added fees, late fines) with what is paid and owed on each. Used on the student profile and the parent's Fees page. */
export default function FeeDuesList({ dues }: { dues: Due[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {dues.map((d) => {
        const paid = d.outstanding <= 0;
        const style = FEE_STATUS_STYLE[paid ? "PAID" : d.overdue ? "OVERDUE" : "PENDING"];
        const notes = [
          d.discount > 0 && `${formatINR(d.discount)} discount`,
          d.waived > 0 && `${formatINR(d.waived)} waived`,
          !paid && d.paid > 0 && `${formatINR(d.paid)} paid`,
          !paid && d.kind === "term" && `Due ${formatIST(d.date, { day: "2-digit", month: "short", year: "numeric" })}`,
          !paid && d.kind === "fine" && d.growing && "Grows daily until the term is paid",
        ].filter(Boolean);
        return (
          <div key={d.key} className="m-row" style={{ display: "grid", gridTemplateColumns: "1.6fr 0.9fr auto", alignItems: "center", gap: 10, padding: "10px 12px", background: "var(--paper)", borderRadius: 8, boxShadow: d.overdue ? "inset 3px 0 0 var(--critical)" : undefined }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>{d.label}</div>
              {notes.length > 0 && <div style={{ fontSize: 10.5, color: "var(--faint)", marginTop: 1 }}>{notes.join(" · ")}</div>}
            </div>
            <div className="mono" style={{ fontSize: 12.5, fontWeight: 700, textAlign: "right" }}>
              {formatINR(d.net)}
            </div>
            <span className="pill" style={{ background: style.bg, color: style.fg }}>
              {paid && d.waived > 0 && d.paid === 0 ? "Waived" : style.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
