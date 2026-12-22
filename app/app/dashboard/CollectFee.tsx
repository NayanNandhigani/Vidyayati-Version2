"use client";

import { useState, useTransition } from "react";
import type { Due } from "@/lib/fee-dues";
import { friendlyError } from "@/lib/friendly-error";
import { unwrap } from "@/lib/unwrap";
import RecordPaymentForm from "../fees/RecordPaymentForm";
import { findDues } from "./collect-actions";
import styles from "./home.module.css";

type Found = { studentId: string; admissionNo: string; dues: Due[] };

/** Office staff type an admission number, tick what the payment is for and record it. */
export default function CollectFee() {
  const [admissionNo, setAdmissionNo] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function find(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFound(null);
    startTransition(async () => {
      try {
        const { studentId, admissionNo: no, dues } = unwrap(await findDues(admissionNo));
        setFound({ studentId, admissionNo: no, dues });
      } catch (err) {
        setError(friendlyError(err, "Could not look up this admission number. Please try again."));
      }
    });
  }

  function done() {
    setFound(null);
    setAdmissionNo("");
  }

  return (
    <section className="card" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 18 }}>
      <form className={styles.find} onSubmit={find}>
        <label className="field">
          Admission number
          <input className="in" value={admissionNo} onChange={(e) => setAdmissionNo(e.target.value)} autoComplete="off" required />
        </label>
        <button type="submit" className={`${styles.btn} ${styles.primary}`} disabled={pending}>
          {pending ? "Finding…" : "Find dues"}
        </button>
      </form>
      {error && (
        <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 600, color: "var(--critical)" }}>
          {error}
        </p>
      )}
      {found && (
        <div>
          <h2 style={{ margin: "0 0 12px", fontSize: 17, fontWeight: 700 }}>Admission number {found.admissionNo}</h2>
          <RecordPaymentForm key={found.studentId} studentId={found.studentId} dues={found.dues} onDone={done} />
        </div>
      )}
    </section>
  );
}
