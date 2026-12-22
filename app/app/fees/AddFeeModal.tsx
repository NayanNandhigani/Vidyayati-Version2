"use client";

import { useState, useTransition } from "react";
import Modal from "@/components/Modal";
import { toast } from "@/components/Toaster";
import { formatINR } from "@/lib/format";
import { friendlyError } from "@/lib/friendly-error";
import { unwrap } from "@/lib/unwrap";
import { addFeeToStudents } from "./depth-actions";

type StudentOption = { id: string; name: string; className: string; classId: string };

/** Adds a fee the user names and prices to one student, several, or a whole class. */
export default function AddFeeModal({ students, preselected, onClose }: { students: StudentOption[]; preselected: string | null; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [classId, setClassId] = useState(() => students.find((s) => s.id === preselected)?.classId ?? "");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(preselected ? [preselected] : []));
  const [error, setError] = useState<string | null>(null);

  const classes = Array.from(new Map(students.map((s) => [s.classId, s.className])).entries()).sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }));
  const q = search.trim().toLowerCase();
  const shown = students.filter((s) => (!classId || s.classId === classId) && (!q || s.name.toLowerCase().includes(q)));
  const allShown = shown.length > 0 && shown.every((s) => picked.has(s.id));

  function toggle(ids: string[], on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function save() {
    if (!name.trim()) return setError("Enter the fee's name, e.g. Exam fee.");
    if (!(Number(amount) > 0)) return setError("Enter an amount more than ₹0.");
    if (picked.size === 0) return setError("Select at least one student.");
    setError(null);
    startTransition(async () => {
      try {
        const r = unwrap(await addFeeToStudents([...picked], name, Number(amount)));
        toast.success(`${name.trim()} added to ${r.added} student${r.added === 1 ? "" : "s"}.`);
        onClose();
      } catch (e) {
        setError(friendlyError(e, "Could not add the fee. Please try again."));
      }
    });
  }

  return (
    <Modal title="Add a fee" subtitle="For anything other than Tuition and Transport, such as Exam, Hostel or a fine." onClose={onClose} width={520}>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1.6fr 1fr", gap: 10 }}>
          <label className="field">
            Fee name
            <input className="in" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Exam fee" autoFocus />
          </label>
          <label className="field">
            Amount per student (₹)
            <input className="in mono" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2000" />
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr", gap: 10 }}>
          <label className="field">
            Class
            <select className="in" value={classId} onChange={(e) => setClassId(e.target.value)}>
              <option value="">All classes</option>
              {classes.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Find a student
            <input className="in" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name" />
          </label>
        </div>
        <div style={{ border: "1px solid var(--line)", borderRadius: 8, overflow: "hidden" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 11px", background: "var(--paper)", borderBottom: "1px solid var(--line)", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>
            <input type="checkbox" checked={allShown} disabled={shown.length === 0} onChange={() => toggle(shown.map((s) => s.id), !allShown)} />
            Select all {shown.length} shown
            <span style={{ marginLeft: "auto", fontWeight: 600, color: "var(--muted)" }}>{picked.size} selected</span>
          </label>
          <div style={{ maxHeight: "min(230px, 30dvh)", overflowY: "auto" }}>
            {shown.length === 0 && <div style={{ padding: 16, fontSize: 12.5, color: "var(--muted)", textAlign: "center" }}>No students found.</div>}
            {shown.map((s) => (
              <label key={s.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 11px", fontSize: 12.5, cursor: "pointer" }}>
                <input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle([s.id], !picked.has(s.id))} />
                <span style={{ fontWeight: 600 }}>{s.name}</span>
                <span style={{ marginLeft: "auto", color: "var(--muted)" }}>{s.className}</span>
              </label>
            ))}
          </div>
        </div>
        {error && (
          <div role="alert" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--critical)" }}>
            {error}
          </div>
        )}
        <button type="button" onClick={save} disabled={pending} style={{ background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 8, padding: 10, fontSize: 13.5, fontWeight: 700, cursor: pending ? "default" : "pointer", opacity: pending ? 0.7 : 1 }}>
          {pending ? "Adding…" : picked.size > 0 && Number(amount) > 0 ? `Add ${formatINR(Number(amount))} to ${picked.size} student${picked.size === 1 ? "" : "s"}` : "Add fee"}
        </button>
      </div>
    </Modal>
  );
}
