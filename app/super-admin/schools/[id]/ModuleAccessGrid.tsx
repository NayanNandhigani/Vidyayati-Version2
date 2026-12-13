"use client";

import { useState, useTransition } from "react";
import { toggleSchoolModule } from "../actions";
import { SCHOOL_MODULES as MODULES } from "@/lib/school-modules";

export default function ModuleAccessGrid({ schoolId, disabledModules }: { schoolId: string; disabledModules: string[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const disabledSet = new Set(disabledModules);

  function toggle(moduleName: string) {
    startTransition(async () => {
      setError(null);
      const result = await toggleSchoolModule(schoolId, moduleName);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {MODULES.map((m) => {
        const enabled = !disabledSet.has(m);
        return (
          <button
            key={m}
            type="button"
            disabled={pending}
            onClick={() => toggle(m)}
            className="pill"
            style={{
              cursor: pending ? "default" : "pointer",
              border: "1px solid " + (enabled ? "transparent" : "var(--line)"),
              background: enabled ? "var(--good-tint)" : "var(--paper)",
              color: enabled ? "var(--good)" : "var(--faint)",
              fontWeight: 600,
            }}
            title={enabled ? "Enabled — click to turn off" : "Disabled — click to turn on"}
          >
            {m} · {enabled ? "On" : "Off"}
          </button>
        );
      })}
    </div>
    {error && <p style={{ color: "var(--critical)", fontSize: 13, marginTop: 8 }}>{error}</p>}
    <p style={{ color: "var(--faint)", fontSize: 12, marginTop: 8 }}>Inventory also needs its feature turned on under Feature access below.</p>
    </div>
  );
}
