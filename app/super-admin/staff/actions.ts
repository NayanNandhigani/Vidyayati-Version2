"use server";

import { revalidatePath } from "next/cache";
import { AccessLevel } from "@prisma/client";
import { db } from "@/lib/db";
import { auth } from "@/auth";
import { PLATFORM_MODULES } from "@/lib/platform-modules";
import { randomPasswordFields } from "@/lib/initial-password";
import { validateEmail } from "@/lib/validation";

// On success the new login's one-time password comes back here so the form
// can show it to the Super Admin once. It is never stored in plain text.
export type StaffFormState = { error?: string; created?: { userId: string; name: string; username: string; password: string } };
export type FormState = { error?: string; success?: boolean };

async function requireSuperAdmin() {
  const session = await auth();
  if (session?.user.role !== "SUPER_ADMIN") {
    throw new Error("Only a Super Admin can manage platform staff and permissions.");
  }
  return session;
}

export async function createPlatformStaff(_prevState: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const session = await auth();
  if (session?.user.role !== "SUPER_ADMIN") return { error: "Only a Super Admin can add platform staff." };

  const name = formData.get("name");
  const username = formData.get("username");
  const email = formData.get("email");
  const phone = formData.get("phone");
  const title = formData.get("title");
  const department = formData.get("department");

  if (typeof name !== "string" || !name.trim() || typeof username !== "string" || !username.trim()) {
    return { error: "Name and username are required." };
  }
  // Email is required for platform staff (Nayan, 2026-12-21).
  if (typeof email !== "string" || !email.trim()) return { error: "Email is required." };
  const emailError = validateEmail(email);
  if (emailError) return { error: emailError };
  const normalizedEmail = email.trim().toLowerCase();

  const normalizedUsername = username.trim().toLowerCase();
  const existing = await db.user.findUnique({ where: { username: normalizedUsername } });
  if (existing) return { error: "A user with this username already exists." };
  const emailTaken = await db.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } });
  if (emailTaken) return { error: "Another account already uses this email." };

  const { password, fields: passwordFields } = await randomPasswordFields();

  const user = await db.user.create({
    data: {
      name: name.trim(),
      username: normalizedUsername,
      email: normalizedEmail,
      phone: typeof phone === "string" && phone ? phone : null,
      role: "PLATFORM_STAFF",
      ...passwordFields,
      platformStaffProfile: {
        create: {
          title: typeof title === "string" && title ? title : null,
          department: typeof department === "string" && department ? department : null,
          dateJoined: new Date(),
          permissions: { create: PLATFORM_MODULES.map((moduleName) => ({ moduleName, accessLevel: "NONE" as AccessLevel })) },
        },
      },
    },
  });

  revalidatePath("/super-admin/staff");
  return { created: { userId: user.id, name: user.name, username: user.username, password } };
}

export async function cyclePlatformPermission(staffId: string, moduleName: string) {
  await requireSuperAdmin();

  const CYCLE: AccessLevel[] = ["NONE", "VIEW", "EDIT"];
  const existing = await db.platformStaffPermission.findUnique({ where: { staffId_moduleName: { staffId, moduleName } } });
  const next = CYCLE[(CYCLE.indexOf(existing?.accessLevel ?? "NONE") + 1) % CYCLE.length];

  await db.platformStaffPermission.upsert({
    where: { staffId_moduleName: { staffId, moduleName } },
    update: { accessLevel: next },
    create: { staffId, moduleName, accessLevel: next },
  });

  revalidatePath("/super-admin/staff");
  return { accessLevel: next };
}

export async function togglePlatformStaffStatus(userId: string): Promise<FormState> {
  await requireSuperAdmin();

  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.role !== "PLATFORM_STAFF") return { error: "Only platform staff accounts can be deactivated here." };

  await db.user.update({
    where: { id: userId },
    data: { status: user.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" },
  });

  revalidatePath("/super-admin/staff");
  return { success: true };
}

/** Gives a platform staff login a new random password, returned once to show the Super Admin (Super Admin only; not for Super Admin accounts). */
export async function resetPlatformStaffPassword(userId: string): Promise<{ error?: string; password?: string }> {
  const session = await auth();
  if (session?.user.role !== "SUPER_ADMIN") return { error: "Only a Super Admin can reset passwords." };
  const user = await db.user.findFirst({ where: { id: userId, schoolId: null, role: "PLATFORM_STAFF" }, select: { id: true } });
  if (!user) return { error: "That platform staff account wasn't found." };
  const { password, fields } = await randomPasswordFields();
  await db.user.update({ where: { id: user.id }, data: fields });
  revalidatePath("/super-admin/staff");
  return { password };
}
