"use client";

import { unwrap } from "@/lib/unwrap";
import { toast } from "@/components/Toaster";
import { friendlyError } from "@/lib/friendly-error";
import { useState, useTransition } from "react";
import { updateFeeSettings } from "./depth-actions";

export default function FeeSettingsPanel({
  gstNumber,
  gstRatePercent,
}: {
  gstNumber: string | null;
  gstRatePercent: number | null;
}) {
  const [, startTransition] = useTransition();
  const [gstNo, setGstNo] = useState(gstNumber ?? "");
  const [gstRate, setGstRate] = useState(gstRatePercent?.toString() ?? "");

  function save() {
    startTransition(async () => {
      try {
        unwrap(await updateFeeSettings(gstNo, gstRate ? Number(gstRate) : null));
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  return (
    <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
      <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--muted)" }}>
        GSTIN
        <input className="in" value={gstNo} onChange={(e) => setGstNo(e.target.value)} onBlur={save} placeholder="22AAAAA0000A1Z5" style={{ width: 130, fontSize: 11.5, padding: "3px 6px" }} />
        Rate
        <input className="in" type="number" min={0} max={100} value={gstRate} onChange={(e) => setGstRate(e.target.value)} onBlur={save} style={{ width: 44, fontSize: 11.5, padding: "3px 6px" }} />%
      </label>
    </div>
  );
}
