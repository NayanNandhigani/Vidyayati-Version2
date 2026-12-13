// Pure seat-counting helpers for Transport. A vehicle's capacity is shared
// by the routes it runs on the same trip; routes on different trips each
// get the full seat count (Nayan, 2026-12-13).

export type RouteSeats = { vehicleId: string | null; tripNumber: number; riders: number };

/** Seats taken on one vehicle's trip, across every route on that trip. */
export function seatsUsedOnTrip(routes: RouteSeats[], vehicleId: string, tripNumber: number): number {
  return routes.filter((r) => r.vehicleId === vehicleId && r.tripNumber === tripNumber).reduce((s, r) => s + r.riders, 0);
}

/** Riders on a vehicle's busiest trip — what decides whether it's full. */
export function busiestTripLoad(routes: RouteSeats[], vehicleId: string): number {
  const byTrip = new Map<number, number>();
  for (const r of routes) if (r.vehicleId === vehicleId) byTrip.set(r.tripNumber, (byTrip.get(r.tripNumber) ?? 0) + r.riders);
  return Math.max(0, ...byTrip.values());
}

/** Parses a trip number from a form value: a whole number from 1 to 20, default 1. */
export function parseTripNumber(value: unknown): { value: number } | { error: string } {
  if (value === null || value === undefined || value === "") return { value: 1 };
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 20) return { error: "Trip must be a whole number from 1 to 20." };
  return { value: n };
}
