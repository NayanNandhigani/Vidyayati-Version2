"use client";

import { useState, useTransition } from "react";
import { friendlyError } from "@/lib/friendly-error";
import { toast } from "@/components/Toaster";
import { unwrap } from "@/lib/unwrap";
import { deleteStop, updateStop } from "./actions";

/** One stop in a route's stop list, with inline edit and delete for users who can edit Transport. */
export default function StopRow({ stop, timeLabel, canEdit }: { stop: { id: string; stopName: string; pickupTime: string }; timeLabel: string | null; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(stop.stopName);
  const [time, setTime] = useState(stop.pickupTime);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      try {
        unwrap(await updateStop(stop.id, name, time));
        setEditing(false);
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  function remove() {
    if (!confirm(`Delete the stop "${stop.stopName}"?`)) return;
    startTransition(async () => {
      try {
        unwrap(await deleteStop(stop.id));
      } catch (e) {
        toast.error(friendlyError(e));
      }
    });
  }

  const linkStyle = { background: "none", border: "none", padding: 0, fontSize: 11.5, fontWeight: 600, cursor: pending ? "default" : "pointer" } as const;

  return (
    <div style={{ display: "flex", gap: 12 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--marigold)", flex: "none" }} />
        <div style={{ width: 1.5, flex: 1, background: "var(--line)", minHeight: 20 }} />
      </div>
      <div style={{ paddingBottom: 16, flex: 1 }}>
        {editing ? (
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input className="in" aria-label="Stop name" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: 120, fontSize: 12 }} />
            <input className="in mono" aria-label="Pickup time" type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ width: 100, fontSize: 12 }} />
            <button type="button" onClick={save} disabled={pending} style={{ ...linkStyle, color: "var(--good)" }}>
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setName(stop.stopName);
                setTime(stop.pickupTime);
                setEditing(false);
              }}
              disabled={pending}
              style={{ ...linkStyle, color: "var(--muted)" }}
            >
              Cancel
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{stop.stopName}</div>
              {timeLabel && (
                <div className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                  {timeLabel}
                </div>
              )}
            </div>
            {canEdit && (
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                <button type="button" onClick={() => setEditing(true)} disabled={pending} style={{ ...linkStyle, color: "var(--teal)" }}>
                  Edit
                </button>
                <button type="button" onClick={remove} disabled={pending} style={{ ...linkStyle, color: "var(--critical)" }}>
                  Delete
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
