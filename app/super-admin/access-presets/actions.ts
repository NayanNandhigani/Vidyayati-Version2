"use server";

import { revalidatePath } from "next/cache";
import type { AccessLevel, Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { scopedDb, scopedCreateData } from "@/lib/tenant-db";
import { runAction, UserError } from "@/lib/action-result";
import { isSchoolModule } from "@/lib/school-modules";
import { presetNeedsClasses, type GrantInput, type PresetModule } from "@/lib/access-presets";

// Only a Super Admin manages school staff access (Nayan, 2026-12-22): not
// School Admins, and not Vidya Yati's own platform staff.
async function requireSuperAdmin() {
  const session = await auth();
  if (session?.user?.role !== "SUPER_ADMIN") throw new UserError("Only a Super Admin can manage access.");
  return session.user;
}

const LEVELS: AccessLevel[] = ["VIEW", "EDIT"];

export async function saveAccessPreset(id: string | null, name: string, modules: PresetModule[]) {
  return runAction(async () => {
    await requireSuperAdmin();
    const cleanName = String(name ?? "").trim().replace(/\s+/g, " ");
    if (cleanName.length < 2) throw new UserError("Enter a name for this preset.");
    if (cleanName.length > 60) throw new UserError("The preset name can be 60 characters at most.");
    const rows = modules.filter((m) => m.accessLevel !== "NONE").map((m) => ({ moduleName: m.moduleName, accessLevel: m.accessLevel }));
    if (rows.some((m) => !isSchoolModule(m.moduleName) || !LEVELS.includes(m.accessLevel))) throw new UserError("Unknown module or access level.");
    if (new Set(rows.map((m) => m.moduleName)).size !== rows.length) throw new UserError("A module is listed twice.");
    if (rows.length === 0) throw new UserError("Choose View or Edit for at least one module.");

    const clash = await db.accessPreset.findFirst({ where: { name: { equals: cleanName, mode: "insensitive" }, ...(id ? { id: { not: id } } : {}) } });
    if (clash) throw new UserError(`There is already a preset called "${clash.name}".`);

    const preset = id
      ? await db.accessPreset.update({ where: { id }, data: { name: cleanName, modules: { deleteMany: {}, create: rows } } })
      : await db.accessPreset.create({ data: { name: cleanName, modules: { create: rows } } });
    revalidatePath("/super-admin/access-presets");
    return { presetId: preset.id };
  }, "saveAccessPreset");
}

export async function deleteAccessPreset(id: string) {
  return runAction(async () => {
    await requireSuperAdmin();
    const held = await db.staffAccessGrant.count({ where: { presetId: id } });
    if (held > 0) throw new UserError(`${held} employee${held === 1 ? " has" : "s have"} this preset. Remove it from them first.`);
    await db.accessPreset.delete({ where: { id } });
    revalidatePath("/super-admin/access-presets");
  }, "deleteAccessPreset");
}

/** Replaces everything one employee of a school has been granted. */
export async function saveStaffAccess(schoolId: string, staffId: string, grants: GrantInput[]) {
  return runAction(async () => {
    const user = await requireSuperAdmin();
    const presetIds = grants.map((g) => g.presetId);
    if (new Set(presetIds).size !== presetIds.length) throw new UserError("A preset is listed twice.");
    const classIds = [...new Set(grants.flatMap((g) => g.classIds))];

    const [staff, presets, classes, current] = await Promise.all([
      db.staffProfile.findFirst({ where: { id: staffId, schoolId, deletedAt: null }, select: { id: true } }),
      db.accessPreset.findMany({ where: { id: { in: presetIds } }, include: { modules: true } }),
      db.class.findMany({ where: { id: { in: classIds }, schoolId }, select: { id: true } }),
      db.staffAccessGrant.findMany({ where: { staffId, schoolId } }),
    ]);
    if (!staff) throw new UserError("This employee is no longer in the school. Please refresh the page.");
    if (presets.length !== presetIds.length) throw new UserError("One of these presets was deleted. Please refresh the page.");
    if (classes.length !== classIds.length) throw new UserError("One of these classes was deleted. Please refresh the page.");

    const wanted = grants.map((g) => {
      const preset = presets.find((p) => p.id === g.presetId)!;
      const needsClasses = presetNeedsClasses(preset.modules);
      if (needsClasses && g.classIds.length === 0) throw new UserError(`Pick at least one class for ${preset.name}.`);
      return { presetId: g.presetId, classIds: needsClasses ? [...new Set(g.classIds)].sort() : [] };
    });

    // scopedDb so each change is in the school's audit log with who made it.
    await scopedDb(schoolId, user.id).$transaction(async (tx) => {
      for (const g of current) if (!presetIds.includes(g.presetId)) await tx.staffAccessGrant.delete({ where: { id: g.id } });
      for (const g of wanted) {
        const had = current.find((c) => c.presetId === g.presetId);
        if (!had) await tx.staffAccessGrant.create({ data: scopedCreateData<Prisma.StaffAccessGrantUncheckedCreateInput>({ staffId, ...g }) });
        else if (had.classIds.join() !== g.classIds.join()) await tx.staffAccessGrant.update({ where: { id: had.id }, data: { classIds: g.classIds } });
      }
    });
    revalidatePath(`/super-admin/schools/${schoolId}`);
  }, "saveStaffAccess");
}
