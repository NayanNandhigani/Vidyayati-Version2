"use client";

import Modal from "@/components/Modal";
import { FormError } from "@/components/form/FormMessages";
import type { ReviewRow } from "@/lib/holidays";

type Props = { title: string; intro: string; confirmLabel: string; rows: ReviewRow[]; pending: boolean; error?: string | null; onBack: () => void; onConfirm: () => void };

/** Shown before a calendar change that would stop saved attendance from counting. */
export default function SavedAttendanceReview({ title, intro, confirmLabel, rows, pending, error, onBack, onConfirm }: Props) {
  const saved = (r: ReviewRow) => [`${r.present} present`, `${r.absent} absent`, ...(r.half ? [`${r.half} half day`] : [])].join(", ");
  const after = (r: ReviewRow) => (r.notCounted === 0 ? "Kept, still counted" : r.notCounted === r.total ? "Kept, not counted" : `Kept, ${r.notCounted} of ${r.total} not counted`);
  const cell = { padding: "9px 10px", borderBottom: "1px solid var(--line)", textAlign: "left" } as const;
  return (
    <Modal title={title} subtitle={intro} onClose={onBack} width={620}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ fontSize: 11.5, color: "var(--faint)" }}>
            <th scope="col" style={cell}>Attendance</th>
            <th scope="col" style={cell}>Saved records</th>
            <th scope="col" style={cell}>After saving</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td style={{ ...cell, fontWeight: 600 }}>{r.label}</td>
              <td style={cell}>{saved(r)}</td>
              <td style={{ ...cell, fontWeight: 600, color: r.notCounted ? "var(--critical)" : "var(--good)" }}>{after(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ margin: "14px 0 0", borderRadius: 8, background: "var(--info-tint)", padding: "10px 14px", fontSize: 13 }}>No record is deleted. If this is undone later, these records count again.</p>
      <div style={{ marginTop: 10 }}>
        <FormError message={error} />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
        <button type="button" onClick={onBack} disabled={pending} style={{ fontFamily: "inherit", background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--ink)" }}>
          Go back
        </button>
        <button type="button" onClick={onConfirm} disabled={pending} style={{ fontFamily: "inherit", background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: "9px 18px", fontSize: 13, fontWeight: 700, cursor: pending ? "default" : "pointer", opacity: pending ? 0.7 : 1 }}>
          {pending ? "Saving…" : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
