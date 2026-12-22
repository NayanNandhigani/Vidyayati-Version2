"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form/FormMessages";
import { friendlyError } from "@/lib/friendly-error";
import { reopenAttendanceDate } from "./holiday-actions";

type Props = { kind: string; name: string; dateText: string; date: string; canReopen: boolean; other?: { text: string; href: string } | null };

/** Takes the roster's place on a closed date. */
export default function HolidayNotice({ kind, name, dateText, date, canReopen, other }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const button = { background: "var(--card)", border: "1px solid var(--line)", borderRadius: 8, padding: "10px 16px", fontSize: 13, fontWeight: 600, color: "var(--ink)", textDecoration: "none", display: "inline-block" } as const;

  function reopen() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await reopenAttendanceDate(date);
        if (res.error) setError(res.error);
      } catch (e) {
        setError(friendlyError(e, "Attendance wasn't reopened. Please try again."));
      }
    });
  }

  return (
    <section role="status" className="card" style={{ background: "#fbeeec", borderColor: "var(--critical-border)", padding: "50px 20px", textAlign: "center" }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: "var(--critical)" }}>🎉 {kind}</div>
      <div className="disp" style={{ fontSize: 30, lineHeight: 1.2, margin: "10px 0 6px", overflowWrap: "anywhere" }}>
        {name}
      </div>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{dateText}</div>
      <div style={{ marginTop: 14, fontSize: 13.5, color: "var(--muted)" }}>Attendance marking is unavailable for this date.</div>
      {other && (
        <div style={{ marginTop: 18 }}>
          <Link href={other.href} style={button}>
            {other.text}
          </Link>
        </div>
      )}
      {canReopen && (
        <div style={{ marginTop: 12 }}>
          <button type="button" onClick={reopen} disabled={pending} style={{ ...button, fontFamily: "inherit", color: "var(--critical)", cursor: pending ? "default" : "pointer", opacity: pending ? 0.7 : 1 }}>
            {pending ? "Reopening…" : "Reopen attendance for this date"}
          </button>
          <div style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}>Only the School Admin sees this button</div>
        </div>
      )}
      <div style={{ maxWidth: 420, margin: "12px auto 0" }}>
        <FormError message={error} />
      </div>
    </section>
  );
}
