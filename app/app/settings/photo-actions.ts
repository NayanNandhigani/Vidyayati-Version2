"use server";

import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { savePersonPhoto } from "@/lib/person-photo";

async function requireAdmin() {
  const session = await auth();
  if (session?.user?.role !== "SCHOOL_ADMIN") throw new Error("Only a School Admin can change profile photos.");
  return session.user.schoolId!;
}

export async function setStudentPhoto(studentId: string, formData: FormData) {
  const schoolId = await requireAdmin();
  await savePersonPhoto(await getScopedDb(), schoolId, "STUDENT", studentId, formData);
}

export async function setStaffPhoto(staffId: string, formData: FormData) {
  const schoolId = await requireAdmin();
  await savePersonPhoto(await getScopedDb(), schoolId, "STAFF", staffId, formData);
}
