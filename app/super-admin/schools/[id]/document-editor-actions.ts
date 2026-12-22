"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { scopedCreateData } from "@/lib/tenant-db";
import { getSchoolToolsDb } from "@/lib/school-tools";
import { saveUploadedFile, deleteUploadedFile } from "@/lib/storage";

export type FormState = { error?: string; success?: boolean };

export async function updateCertificateTemplate(schoolId: string, _prevState: FormState, formData: FormData): Promise<FormState> {
  const sdb = await getSchoolToolsDb(schoolId);

  const id = formData.get("id");
  const label = formData.get("label");
  const title = formData.get("title");
  const bodyText = formData.get("bodyText");
  if (typeof id !== "string" || !id) return { error: "Missing template." };
  if (typeof label !== "string" || !label.trim()) return { error: "Label is required." };
  if (typeof title !== "string" || !title.trim()) return { error: "Printed title is required." };
  if (typeof bodyText !== "string" || !bodyText.trim()) return { error: "Certificate text is required." };

  const existing = await sdb.certificateTemplate.findUnique({ where: { id } });

  let logoPath = existing?.logoPath ?? null;
  const logoFile = formData.get("logo");
  if (logoFile instanceof File && logoFile.size > 0) {
    const bytes = Buffer.from(await logoFile.arrayBuffer());
    const { storagePath } = await saveUploadedFile(`certificates/${schoolId}`, logoFile.name, bytes);
    if (existing?.logoPath) await deleteUploadedFile(existing.logoPath);
    logoPath = storagePath;
  }

  await sdb.certificateTemplate.update({
    where: { id },
    data: { label: label.trim(), title: title.trim(), bodyText: bodyText.trim(), logoPath },
  });

  revalidatePath(`/super-admin/schools/${schoolId}`);
  revalidatePath("/app/certificates");
  return { success: true };
}

export async function removeCertificateTemplateLogo(schoolId: string, id: string) {
  const sdb = await getSchoolToolsDb(schoolId);

  const existing = await sdb.certificateTemplate.findUnique({ where: { id } });
  if (!existing?.logoPath) return;

  await deleteUploadedFile(existing.logoPath);
  await sdb.certificateTemplate.update({ where: { id }, data: { logoPath: null } });

  revalidatePath(`/super-admin/schools/${schoolId}`);
  revalidatePath("/app/certificates");
}

export async function createCustomCertificateTemplate(schoolId: string, _prevState: FormState, formData: FormData): Promise<FormState> {
  const sdb = await getSchoolToolsDb(schoolId);

  const label = formData.get("label");
  if (typeof label !== "string" || !label.trim()) return { error: "Name is required." };

  await sdb.certificateTemplate.create({
    data: scopedCreateData<Prisma.CertificateTemplateUncheckedCreateInput>({
      type: "CUSTOM",
      label: label.trim(),
      title: label.trim(),
      bodyText: "This is to certify that {{name}}, Admission No. {{admissionNo}}, a student of {{class}}, {{school}}, ...",
    }),
  });

  revalidatePath(`/super-admin/schools/${schoolId}`);
  revalidatePath("/app/certificates");
  return { success: true };
}

export async function deleteCertificateTemplate(schoolId: string, id: string): Promise<{ error?: string }> {
  const sdb = await getSchoolToolsDb(schoolId);

  const issuedCount = await sdb.certificateIssued.count({ where: { templateId: id } });
  if (issuedCount > 0) {
    return { error: `Cannot delete — ${issuedCount} certificate${issuedCount === 1 ? "" : "s"} already issued from this template.` };
  }

  const existing = await sdb.certificateTemplate.findUnique({ where: { id } });
  if (existing?.logoPath) await deleteUploadedFile(existing.logoPath);
  await sdb.certificateTemplate.delete({ where: { id } });

  revalidatePath(`/super-admin/schools/${schoolId}`);
  revalidatePath("/app/certificates");
  return {};
}
