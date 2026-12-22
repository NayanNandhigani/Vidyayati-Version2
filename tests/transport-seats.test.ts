import { describe, it, expect } from "vitest";
import { seatsUsedOnTrip, busiestTripLoad, parseTripNumber } from "@/lib/transport";

const routes = [
  { vehicleId: "bus1", tripNumber: 1, riders: 20 },
  { vehicleId: "bus1", tripNumber: 1, riders: 10 },
  { vehicleId: "bus1", tripNumber: 2, riders: 25 },
  { vehicleId: "bus2", tripNumber: 1, riders: 5 },
  { vehicleId: null, tripNumber: 1, riders: 3 },
];

describe("transport seats per trip", () => {
  it("shares seats between routes on the same vehicle and trip", () => {
    expect(seatsUsedOnTrip(routes, "bus1", 1)).toBe(30);
  });
  it("gives a different trip its own full set of seats", () => {
    expect(seatsUsedOnTrip(routes, "bus1", 2)).toBe(25);
    expect(seatsUsedOnTrip(routes, "bus1", 3)).toBe(0);
  });
  it("reports the busiest trip for a vehicle", () => {
    expect(busiestTripLoad(routes, "bus1")).toBe(30);
    expect(busiestTripLoad(routes, "bus2")).toBe(5);
    expect(busiestTripLoad(routes, "none")).toBe(0);
  });
  it("parses trip numbers, defaulting to 1", () => {
    expect(parseTripNumber("")).toEqual({ value: 1 });
    expect(parseTripNumber("2")).toEqual({ value: 2 });
    expect(parseTripNumber("0")).toHaveProperty("error");
    expect(parseTripNumber("1.5")).toHaveProperty("error");
  });
});
