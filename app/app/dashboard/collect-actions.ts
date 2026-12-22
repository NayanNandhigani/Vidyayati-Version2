"use server";

import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { UserError, runAction } from "@/lib/action-result";
import { buildDues } from "@/lib/fee-dues";
import { todayISTDate } from "@/lib/ist";

/** What is owed under one admission number, for collecting a fee from the home page. Never returns the student's name: office staff get no student data. */
export async function findDues(admissionNo: string) {
  return runAction(async () => {
    await requireModuleAccess("Fees", "EDIT");
    const typed = String(admissionNo).trim();
    if (!typed) throw new UserError("Enter an admission number.");
    const sdb = await getScopedDb();
    const student = await sdb.student.findFirst({
      where: { admissionNo: { equals: typed, mode: "insensitive" } },
      select: { id: true, admissionNo: true, feeInstalments: { include: { feeStructure: true, payments: true } }, feeAdjustments: { include: { payments: true } } },
    });
    if (!student) throw new UserError(`No student has admission number ${typed}. Please check it and try again.`);
    return { studentId: student.id, admissionNo: student.admissionNo, dues: buildDues(student.feeInstalments, student.feeAdjustments, todayISTDate()) };
  }, "findDues");
}
