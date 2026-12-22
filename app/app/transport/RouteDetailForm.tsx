"use client";

import { friendlyError } from "@/lib/friendly-error";
import { toast } from "@/components/Toaster";
import { unwrap } from "@/lib/unwrap";
import { useState, useTransition } from "react";
import { updateRouteVehicle } from "./actions";

export default function RouteDetailForm({ routeId, vehicleId, tripNumber, vehicles }: { routeId: string; vehicleId: string | null; tripNumber: number; vehicles: { id: string; vehicleNo: string }[] }) {
  const [, startTransition] = useTransition();
  const [selectedVehicle, setSelectedVehicle] = useState(vehicleId ?? "");
  const [trip, setTrip] = useState(String(tripNumber));

  function save(nextVehicle: string, nextTrip: string) {
    startTransition(async () => {
      try {
        unwrap(await updateRouteVehicle(routeId, nextVehicle || null, Number(nextTrip)));
      } catch (e) {
        // Put the fields back to what's saved, so the form never shows a value that was refused.
        setSelectedVehicle(vehicleId ?? "");
        setTrip(String(tripNumber));
        toast.error(friendlyError(e));
      }
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 320 }}>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5, color: "var(--muted)" }}>
        Vehicle
        <select
          className="in"
          value={selectedVehicle}
          onChange={(e) => {
            setSelectedVehicle(e.target.value);
            save(e.target.value, trip);
          }}
          style={{ width: 170, fontSize: 11.5 }}
        >
          <option value="">Not assigned</option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {v.vehicleNo}
            </option>
          ))}
        </select>
      </label>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5, color: "var(--muted)" }} title="Routes on the same vehicle and trip share its seats. A different trip gets the full seat count.">
        Trip of this vehicle
        <select
          className="in"
          value={trip}
          onChange={(e) => {
            setTrip(e.target.value);
            save(selectedVehicle, e.target.value);
          }}
          style={{ width: 90, fontSize: 11.5 }}
        >
          {Array.from({ length: Math.max(6, Number(trip)) }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              Trip {n}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
