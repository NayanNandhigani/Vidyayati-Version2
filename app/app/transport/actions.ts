"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { parseMoney } from "@/lib/validation";
import { UserError, requireMoney, runAction, type ActionResult } from "@/lib/action-result";
import { refreshInstalmentsForStudent } from "@/lib/fee-instalments";
import { parseTripNumber } from "@/lib/transport";
import type { ScopedDb } from "@/lib/tenant-db";

export type FormState = { error?: string };

export async function createRoute(_prevState: FormState, formData: FormData): Promise<FormState> {
  await requireModuleAccess("Transport", "EDIT");
  const sdb = await getScopedDb();

  const name = formData.get("name");
  const vehicleId = formData.get("vehicleId");
  const feeAmount = formData.get("feeAmount");
  const trip = parseTripNumber(formData.get("tripNumber"));
  if ("error" in trip) return { error: trip.error };

  if (typeof name !== "string" || !name.trim()) return { error: "Route name is required." };
  const fee = parseMoney(feeAmount, "Route fee");
  if (fee.error) return { error: fee.error };

  const vehicleIdValue = typeof vehicleId === "string" && vehicleId ? vehicleId : null;
  if (vehicleIdValue) {
    const vehicle = await sdb.transportVehicle.findUnique({ where: { id: vehicleIdValue }, select: { id: true } });
    if (!vehicle) return { error: "That vehicle could not be found." };
  }

  const route = await sdb.transportRoute.create({
    data: scopedCreateData<Prisma.TransportRouteUncheckedCreateInput>({
      name: name.trim(),
      vehicleId: vehicleIdValue,
      feeAmount: fee.value,
      tripNumber: trip.value,
    }),
  });

  revalidatePath("/app/transport");
  redirect(`/app/transport?tab=routes&route=${route.id}`);
}

export async function updateRouteVehicleAndFee(routeId: string, vehicleId: string | null, feeAmount: number | null, tripNumber = 1) {
  return runAction(async () => {
    await requireModuleAccess("Transport", "EDIT");
    requireMoney(feeAmount, "Route fee");
    const sdb = await getScopedDb();
    const trip = parseTripNumber(tripNumber);
    if ("error" in trip) throw new UserError(trip.error);
    const before = await sdb.transportRoute.findUnique({ where: { id: routeId }, select: { feeAmount: true, vehicleId: true, tripNumber: true, _count: { select: { assignments: true } } } });
    if (!before) throw new UserError("This route no longer exists. Please refresh the page.");
    if (vehicleId) {
      const vehicle = await sdb.transportVehicle.findUnique({ where: { id: vehicleId }, select: { id: true, capacity: true } });
      if (!vehicle) throw new UserError("That vehicle could not be found.");
      // Moving this route onto a vehicle/trip must not overfill it.
      const moving = before.vehicleId !== vehicleId || before.tripNumber !== trip.value;
      if (moving && vehicle.capacity != null && before._count.assignments > 0) {
        const others = await sdb.studentTransportAssignment.count({ where: { route: { vehicleId, tripNumber: trip.value, id: { not: routeId } } } });
        if (others + before._count.assignments > vehicle.capacity) {
          throw new UserError(`That would put ${others + before._count.assignments} students on a ${vehicle.capacity}-seat vehicle for Trip ${trip.value}. Choose another trip or vehicle.`);
        }
      }
    }
    await sdb.transportRoute.update({ where: { id: routeId }, data: { vehicleId, feeAmount, tripNumber: trip.value } });
    // The route's fee is what its students are billed for Transport, so a
    // changed fee refreshes their unpaid instalments (paid ones never change).
    const oldFee = before.feeAmount != null ? Number(before.feeAmount) : null;
    if (oldFee !== feeAmount) {
      const riders = await sdb.studentTransportAssignment.findMany({ where: { routeId }, select: { studentId: true } });
      for (const r of riders) await refreshInstalmentsForStudent(sdb, r.studentId);
      if (riders.length > 0) revalidatePath("/app/fees");
    }
    revalidatePath("/app/transport");
  }, "updateRouteVehicleAndFee");
}

export async function addStop(routeId: string, stopName: string, pickupTime: string) {
  await requireModuleAccess("Transport", "EDIT");
  const sdb = await getScopedDb();
  await sdb.transportRoute.findUniqueOrThrow({ where: { id: routeId }, select: { id: true } });
  const count = await sdb.transportStop.count({ where: { routeId } });

  await sdb.transportStop.create({
    data: scopedCreateData<Prisma.TransportStopUncheckedCreateInput>({
      routeId,
      stopName,
      pickupTime: pickupTime ? new Date(`1970-01-01T${pickupTime}:00`) : null,
      sequence: count + 1,
    }),
  });

  revalidatePath("/app/transport");
}

/** Renames a route. */
export async function renameRoute(routeId: string, name: string): Promise<ActionResult> {
  await requireModuleAccess("Transport", "EDIT");
  return runAction(async () => {
    const trimmed = name.trim();
    if (!trimmed) throw new UserError("Route name is required.");
    const sdb = await getScopedDb();
    const route = await sdb.transportRoute.findUnique({ where: { id: routeId }, select: { id: true } });
    if (!route) throw new UserError("This route no longer exists. Please refresh the page.");
    await sdb.transportRoute.update({ where: { id: routeId }, data: { name: trimmed } });
    revalidatePath("/app/transport");
    return {};
  }, "renameRoute");
}

/**
 * Deletes a route and its stops. Refused while any student is still
 * assigned to it, or while it has transport attendance history (deleting
 * the route would cascade-delete that history), so nothing a school has
 * recorded is lost by accident.
 */
export async function deleteRoute(routeId: string): Promise<ActionResult> {
  await requireModuleAccess("Transport", "EDIT");
  return runAction(async () => {
    const sdb = await getScopedDb();
    const route = await sdb.transportRoute.findUnique({ where: { id: routeId }, select: { id: true, name: true } });
    if (!route) throw new UserError("This route no longer exists. Please refresh the page.");
    const [assigned, attendance] = await Promise.all([
      sdb.studentTransportAssignment.count({ where: { routeId } }),
      sdb.transportAttendance.count({ where: { routeId } }),
    ]);
    if (assigned > 0) {
      throw new UserError(`${assigned} student${assigned === 1 ? " is" : "s are"} still assigned to ${route.name}. Move or unassign them on the Assignments tab first.`);
    }
    if (attendance > 0) {
      throw new UserError(`${route.name} has ${attendance} transport attendance record${attendance === 1 ? "" : "s"}, which would be lost. It can't be deleted.`);
    }
    await sdb.transportRoute.delete({ where: { id: routeId } }); // stops cascade
    revalidatePath("/app/transport");
    return {};
  }, "deleteRoute");
}

/** Edits a stop's name and pickup time. */
export async function updateStop(stopId: string, stopName: string, pickupTime: string): Promise<ActionResult> {
  await requireModuleAccess("Transport", "EDIT");
  return runAction(async () => {
    const trimmed = stopName.trim();
    if (!trimmed) throw new UserError("Stop name is required.");
    const sdb = await getScopedDb();
    const stop = await sdb.transportStop.findUnique({ where: { id: stopId }, select: { id: true } });
    if (!stop) throw new UserError("This stop no longer exists. Please refresh the page.");
    await sdb.transportStop.update({
      where: { id: stopId },
      data: { stopName: trimmed, pickupTime: pickupTime ? new Date(`1970-01-01T${pickupTime}:00`) : null },
    });
    revalidatePath("/app/transport");
    return {};
  }, "updateStop");
}

/** Deletes a stop and renumbers the rest of the route. Refused while students are picked up there. */
export async function deleteStop(stopId: string): Promise<ActionResult> {
  await requireModuleAccess("Transport", "EDIT");
  return runAction(async () => {
    const sdb = await getScopedDb();
    const stop = await sdb.transportStop.findUnique({ where: { id: stopId }, select: { id: true, routeId: true, stopName: true } });
    if (!stop) throw new UserError("This stop no longer exists. Please refresh the page.");
    const assigned = await sdb.studentTransportAssignment.count({ where: { stopId } });
    if (assigned > 0) {
      throw new UserError(`${assigned} student${assigned === 1 ? " is" : "s are"} picked up at ${stop.stopName}. Move them to another stop first.`);
    }
    await sdb.transportStop.delete({ where: { id: stopId } });
    const remaining = await sdb.transportStop.findMany({ where: { routeId: stop.routeId }, orderBy: { sequence: "asc" }, select: { id: true, sequence: true } });
    for (const [i, r] of remaining.entries()) {
      if (r.sequence !== i + 1) await sdb.transportStop.update({ where: { id: r.id }, data: { sequence: i + 1 } });
    }
    revalidatePath("/app/transport");
    return {};
  }, "deleteStop");
}

async function refreshStudentInstalments(sdb: ScopedDb, studentId: string) {
  await refreshInstalmentsForStudent(sdb, studentId);
  revalidatePath("/app/fees");
  revalidatePath(`/app/students/${studentId}`);
}

// ------------------------------------------------------- Student assignment

/**
 * Assigns (or re-assigns) a student to a route + one of its stops — upserts
 * on studentId, since a student can only ever be on one route at a time.
 * Capacity belongs to the vehicle, so seats are counted across every route
 * that vehicle runs on the same trip (different trips each get full seats). Returns { error } for a full vehicle rather than
 * throwing, so the message reaches the user in production.
 */
export async function assignStudentToRoute(studentId: string, routeId: string, stopId: string): Promise<ActionResult> {
  await requireModuleAccess("Transport", "EDIT");
  return runAction(async () => {
    const sdb = await getScopedDb();
    const route = await sdb.transportRoute.findUnique({ where: { id: routeId }, include: { vehicle: true } });
    if (!route) throw new UserError("This route no longer exists. Please refresh the page.");
    const [student, stop] = await Promise.all([
      sdb.student.findUnique({ where: { id: studentId }, select: { id: true } }),
      sdb.transportStop.findFirst({ where: { id: stopId, routeId }, select: { id: true } }),
    ]);
    if (!student) throw new UserError("This student no longer exists. Please refresh the page.");
    if (!stop) throw new UserError("Pick a stop on this route.");

    const vehicle = route.vehicle;
    if (vehicle?.capacity != null) {
      const seated = await sdb.studentTransportAssignment.count({ where: { route: { vehicleId: vehicle.id, tripNumber: route.tripNumber }, studentId: { not: studentId } } });
      if (seated >= vehicle.capacity) {
        throw new UserError(`This vehicle is full on Trip ${route.tripNumber} (${seated}/${vehicle.capacity} seats). Increase capacity, or choose another vehicle or trip.`);
      }
    }

    await sdb.studentTransportAssignment.upsert({
      where: { studentId },
      update: { routeId, stopId },
      create: scopedCreateData<Prisma.StudentTransportAssignmentUncheckedCreateInput>({ studentId, routeId, stopId }),
    });
    await refreshStudentInstalments(sdb, studentId);

    revalidatePath("/app/transport");
    return {};
  }, "assignStudentToRoute");
}

export async function unassignStudentFromRoute(studentId: string) {
  await requireModuleAccess("Transport", "EDIT");
  const sdb = await getScopedDb();
  const removed = await sdb.studentTransportAssignment.deleteMany({ where: { studentId } });
  if (removed.count > 0) await refreshStudentInstalments(sdb, studentId);
  revalidatePath("/app/transport");
}
