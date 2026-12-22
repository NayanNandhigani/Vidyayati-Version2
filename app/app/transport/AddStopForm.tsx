"use client";

import { useState, useTransition } from "react";
import { friendlyError } from "@/lib/friendly-error";
import { toast } from "@/components/Toaster";
import { unwrap } from "@/lib/unwrap";
import { addStop } from "./actions";

export default function AddStopForm({ routeId }: { routeId: string }) {
  const [name, setName] = useState("");
  const [time, setTime] = useState("");
  const [fee, setFee] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    if (!name.trim()) return;
    startTransition(async () => {
      try {
        unwrap(await addStop(routeId, name, time, fee ? Number(fee) : null));
        setName("");
        setTime("");
        setFee("");
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      <input className="in" aria-label="New stop name" placeholder="Stop name" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: "1 1 100%", fontSize: 12 }} />
      <input className="in mono" aria-label="New stop pickup time" type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ width: 100, fontSize: 12 }} />
      <input className="in mono" aria-label="New stop bus fee per year" type="number" min={0} placeholder="Fee ₹ / year" value={fee} onChange={(e) => setFee(e.target.value)} style={{ flex: 1, minWidth: 100, fontSize: 12 }} />
      <button type="button" onClick={submit} disabled={pending} style={{ background: "var(--marigold)", color: "#fff", border: "none", borderRadius: 6, padding: "0 12px", minHeight: 32, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
        Add
      </button>
    </div>
  );
}
