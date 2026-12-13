"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { friendlyError } from "@/lib/friendly-error";
import { toast } from "@/components/Toaster";
import { unwrap } from "@/lib/unwrap";
import { deleteRoute, renameRoute } from "./actions";

/** Rename and delete for the selected route on the Routes tab. */
export default function RouteNameControls({ routeId, name }: { routeId: string; name: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      try {
        unwrap(await renameRoute(routeId, value));
        setEditing(false);
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  function remove() {
    if (!confirm(`Delete the route "${name}" and all its stops? This can't be undone.`)) return;
    startTransition(async () => {
      try {
        unwrap(await deleteRoute(routeId));
        router.push("/app/transport?tab=routes");
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  const linkStyle = { background: "none", border: "none", padding: 0, fontSize: 11.5, fontWeight: 600, cursor: pending ? "default" : "pointer" } as const;

  if (editing) {
    return (
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input className="in" aria-label="Route name" value={value} onChange={(e) => setValue(e.target.value)} style={{ flex: 1, fontSize: 12 }} />
        <button type="button" onClick={save} disabled={pending} style={{ ...linkStyle, color: "var(--good)" }}>
          Save
        </button>
        <button
          type="button"
          onClick={() => {
            setValue(name);
            setEditing(false);
          }}
          disabled={pending}
          style={{ ...linkStyle, color: "var(--muted)" }}
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", gap: 10 }}>
      <button type="button" onClick={() => setEditing(true)} disabled={pending} style={{ ...linkStyle, color: "var(--teal)" }}>
        Rename
      </button>
      <button type="button" onClick={remove} disabled={pending} style={{ ...linkStyle, color: "var(--critical)" }}>
        Delete route
      </button>
    </div>
  );
}
