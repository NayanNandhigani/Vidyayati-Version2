"use client";

import { useState, useTransition } from "react";
import { reviewSchoolStaffProfile, setStaffProfileDocumentStatus } from "./staff-profile-actions";
import s from "@/app/super-admin/my-profile/profile.module.css";

/** Shows a sensitive value masked until Show is pressed. */
export function Reveal({ masked, value }: { masked: string; value: string }) {
  const [shown, setShown] = useState(false);
  return (
    <span>
      {shown ? value : masked}
      <button type="button" className={s.linkBtn} style={{ marginLeft: 8 }} onClick={() => setShown(!shown)}>
        {shown ? "Hide" : "Show"}
      </button>
    </span>
  );
}

/** School Admin: Request changes / Mark as verified. */
export function ReviewActions({ staffId, status }: { staffId: string; status: string }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function run(decision: "verify" | "changes") {
    setError(null);
    start(async () => {
      const res = await reviewSchoolStaffProfile(staffId, decision, note);
      if (res.error) setError(res.error);
      else {
        setAsking(false);
        setNote("");
      }
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end", flex: "1 1 260px", maxWidth: 420 }}>
      {!asking ? (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button type="button" className={s.secondary} disabled={pending || status === "NOT_STARTED"} onClick={() => setAsking(true)}>
            Request changes
          </button>
          <button type="button" className={s.primary} style={{ background: "var(--good)" }} disabled={pending || status !== "SUBMITTED"} onClick={() => run("verify")} title={status !== "SUBMITTED" ? "The profile has to be complete (submitted) first" : undefined}>
            {pending ? "Saving…" : status === "VERIFIED" ? "Verified" : "Mark as verified"}
          </button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, width: "100%" }}>
          <label className="field">
            What should the staff member change?
            <textarea className="in" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The PAN card upload is blurry. Please upload a clearer copy." />
          </label>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" className={s.secondary} onClick={() => setAsking(false)} disabled={pending}>
              Cancel
            </button>
            <button type="button" className={s.primary} onClick={() => run("changes")} disabled={pending}>
              {pending ? "Sending…" : "Send back to staff member"}
            </button>
          </div>
        </div>
      )}
      {status === "SUBMITTED" && !asking && <div className={s.note}>Verifying also marks every uploaded document as verified.</div>}
      {error && <div className={s.fieldError}>{error}</div>}
    </div>
  );
}

export function DocStatusButton({ documentId, status }: { documentId: string; status: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const next = status === "VERIFIED" ? "TO_REVIEW" : "VERIFIED";
  return (
    <span>
      <button
        type="button"
        className={s.linkBtn}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await setStaffProfileDocumentStatus(documentId, next);
            setError(res.error ?? null);
          })
        }
      >
        {pending ? "Saving…" : status === "VERIFIED" ? "Undo verify" : "Verify"}
      </button>
      {error && <span className={s.fieldError}> {error}</span>}
    </span>
  );
}
