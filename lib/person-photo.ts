import { revalidatePath } from "next/cache";
import type { ScopedDb } from "@/lib/tenant-db";
import { saveUploadedFile, deleteUploadedFile } from "@/lib/storage";

/** Replaces a student's or staff member's photo. Callers check who may do this first. */
export async function savePersonPhoto(sdb: ScopedDb, schoolId: string, kind: "STUDENT" | "STAFF", personId: string, formData: FormData) {
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return;

  const where = { id: personId };
  const existing = kind === "STUDENT" ? await sdb.student.findUniqueOrThrow({ where, select: { photoPath: true } }) : await sdb.staffProfile.findUniqueOrThrow({ where, select: { photoPath: true } });
  const { storagePath } = await saveUploadedFile(`idcards/${schoolId}`, file.name, Buffer.from(await file.arrayBuffer()));
  if (kind === "STUDENT") await sdb.student.update({ where, data: { photoPath: storagePath } });
  else await sdb.staffProfile.update({ where, data: { photoPath: storagePath } });
  if (existing.photoPath) await deleteUploadedFile(existing.photoPath);

  const base = kind === "STUDENT" ? "/app/students" : "/app/employees";
  revalidatePath(base);
  revalidatePath(`${base}/${personId}`);
}
