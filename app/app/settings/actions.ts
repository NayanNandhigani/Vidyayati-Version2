"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { auth, unstable_update } from "@/auth";
import { db } from "@/lib/db";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";
import { newPasswordSchema } from "@/lib/validation";
import { runAction } from "@/lib/action-result";
import { parseSchoolGeneral, type SchoolGeneralValues } from "@/lib/school-fields";
import { LOGO_DIR, detectLogoType, logoFileError } from "@/lib/school-branding";
import { saveUploadedFile, deleteUploadedFile } from "@/lib/storage";
import { ownPasswordFields } from "@/lib/initial-password";

async function requireAdmin() {
  const session = await auth();
  if (session!.user.role !== "SCHOOL_ADMIN") throw new Error("Only a School Admin can change settings.");
}

export type FormState = { error?: string; success?: boolean };

export type GeneralFormState = {
  error?: string;
  success?: boolean;
  fieldErrors?: Partial<Record<keyof SchoolGeneralValues, string>>;
  values?: SchoolGeneralValues;
};

export async function saveGeneral(_prevState: GeneralFormState, formData: FormData): Promise<GeneralFormState> {
  await requireAdmin();
  const session = await auth();
  const schoolId = session!.user.schoolId!;

  const input: Record<string, string> = {};
  for (const [k, v] of formData.entries()) if (typeof v === "string") input[k] = v;

  const current = await db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { state: true } });
  const parsed = parseSchoolGeneral(input, current);
  if (parsed.fieldErrors) return { error: "Please fix the highlighted fields.", fieldErrors: parsed.fieldErrors, values: parsed.values };

  const result = await runAction(() => db.school.update({ where: { id: schoolId }, data: parsed.data }), "saveGeneral");
  if (result.ok !== true) return { error: result.error, values: parsed.values };

  revalidatePath("/app/settings");
  revalidatePath("/app/dashboard");
  return { success: true, values: parsed.values };
}

export async function createAcademicYear(_prevState: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const sdb = await getScopedDb();

  const label = formData.get("label");
  const startDate = formData.get("startDate");
  const endDate = formData.get("endDate");

  if (typeof label !== "string" || !label.trim() || typeof startDate !== "string" || !startDate || typeof endDate !== "string" || !endDate) {
    return { error: "Label and both dates are required." };
  }

  const start = new Date(startDate);
  const end = new Date(endDate);
  if (end <= start) return { error: "End date must be after the start date." };

  // Architecture V1, Phase 4, item 40 — an academic year's own date range
  // shouldn't overlap another year already set up for this school.
  const overlapping = await sdb.academicYear.findFirst({ where: { startDate: { lt: end }, endDate: { gt: start } } });
  if (overlapping) return { error: `This date range overlaps the existing academic year "${overlapping.label}".` };

  await sdb.academicYear.create({
    data: scopedCreateData<Prisma.AcademicYearUncheckedCreateInput>({
      label: label.trim(),
      startDate: start,
      endDate: end,
      isCurrent: false,
    }),
  });

  revalidatePath("/app/settings");
  redirect("/app/settings?panel=years");
}

export async function setCurrentYear(yearId: string) {
  await requireAdmin();
  const sdb = await getScopedDb();
  await sdb.$transaction([
    sdb.academicYear.updateMany({ data: { isCurrent: false }, where: {} }),
    sdb.academicYear.update({ where: { id: yearId }, data: { isCurrent: true } }),
  ]);
  revalidatePath("/app/settings");
  revalidatePath("/app/dashboard");
}

export async function changePassword(_prevState: FormState, formData: FormData): Promise<FormState> {
  const session = await auth();
  if (!session?.user) return { error: "Not signed in." };
  const sdb = await getScopedDb();

  const currentPassword = formData.get("currentPassword");
  const newPassword = formData.get("newPassword");
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return { error: "Enter your current and new password." };
  }

  const user = await sdb.user.findUniqueOrThrow({ where: { id: session.user.id } });
  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) return { error: "Current password is incorrect." };

  const parsed = newPasswordSchema.safeParse({ newPassword, username: user.username });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid password." };

  await sdb.user.update({ where: { id: user.id }, data: await ownPasswordFields(newPassword) });

  // Refresh the JWT immediately so the next request's middleware check sees
  // mustChangePassword: false — otherwise it'd bounce them right back here.
  await unstable_update({ user: { mustChangePassword: false } });

  return { success: true };
}

/** Uploads the school logo shown in the portal header (replacing any earlier one). */
export async function uploadSchoolLogo(formData: FormData): Promise<{ error?: string }> {
  await requireAdmin();
  const session = await auth();
  const schoolId = session!.user.schoolId!;
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an image file to upload." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const problem = logoFileError(bytes);
  if (problem) return { error: problem };

  const result = await runAction(async () => {
    const current = await db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { logoPath: true } });
    // The stored name ends in the type read from the bytes, not whatever the upload was called.
    const { storagePath } = await saveUploadedFile(`${LOGO_DIR}/${schoolId}`, `logo.${detectLogoType(bytes)!.ext}`, bytes);
    await db.school.update({ where: { id: schoolId }, data: { logoPath: storagePath } });
    if (current.logoPath) await deleteUploadedFile(current.logoPath);
    return {};
  }, "uploadSchoolLogo");
  if (result.ok !== true) return { error: result.error };

  revalidatePath("/app", "layout");
  return {};
}

/** Removes the school logo; the header goes back to showing the school's initials. */
export async function removeSchoolLogo(): Promise<{ error?: string }> {
  await requireAdmin();
  const session = await auth();
  const schoolId = session!.user.schoolId!;
  const result = await runAction(async () => {
    const current = await db.school.findUniqueOrThrow({ where: { id: schoolId }, select: { logoPath: true } });
    await db.school.update({ where: { id: schoolId }, data: { logoPath: null } });
    if (current.logoPath) await deleteUploadedFile(current.logoPath);
    return {};
  }, "removeSchoolLogo");
  if (result.ok !== true) return { error: result.error };

  revalidatePath("/app", "layout");
  return {};
}
