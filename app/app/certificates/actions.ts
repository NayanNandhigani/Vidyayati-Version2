"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { renderCertificateBody } from "@/lib/certificates";

export async function issueCertificate(templateId: string, studentId: string) {
  await requireModuleAccess("Certificates", "EDIT");
  const session = await auth();
  const sdb = await getScopedDb();

  const staffProfile =
    session!.user.role === "STAFF" ? await db.staffProfile.findUnique({ where: { userId: session!.user.id } }) : null;

  const [template, student, school, currentYear] = await Promise.all([
    sdb.certificateTemplate.findUniqueOrThrow({ where: { id: templateId } }),
    sdb.student.findUniqueOrThrow({ where: { id: studentId }, include: { class: true } }),
    db.school.findUniqueOrThrow({ where: { id: session!.user.schoolId! } }),
    sdb.academicYear.findFirst({ where: { isCurrent: true } }),
  ]);

  const renderedBody = renderCertificateBody(template.bodyText, {
    name: `${student.firstName} ${student.surname}`,
    admissionNo: student.admissionNo,
    school: school.name,
    class: `Class ${student.class.grade}, Section ${student.class.section}`,
    year: currentYear?.label ?? "—",
  });

  const issued = await sdb.certificateIssued.create({
    data: scopedCreateData<Prisma.CertificateIssuedUncheckedCreateInput>({
      studentId,
      templateId,
      issuedDate: new Date(),
      issuedByStaffId: staffProfile?.id ?? null,
      renderedBody,
    }),
  });

  revalidatePath("/app/certificates");
  return { id: issued.id };
}
