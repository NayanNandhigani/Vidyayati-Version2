"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { auth } from "@/auth";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { studentName } from "@/lib/format";
import { UserError, runAction } from "@/lib/action-result";
import { buildDues, checkPaymentLines, round2, type PaymentLine } from "@/lib/fee-dues";
import { loadFineRule, syncStudentFees } from "@/lib/fee-sync";
import { isFutureDateIST, parseDateOnly } from "@/lib/ist";

const METHODS = ["Bank Transfer", "UPI", "Cash", "Cheque", "Card"];

/**
 * Records one payment against the fees staff ticked (Nayan, 2026-12-22:
 * staff choose what each payment is for). One FeePayment row per ticked
 * line, with a single Accounts income row for the total.
 */
export async function recordPayment(input: { studentId: string; lines: PaymentLine[]; method: string; referenceNo: string; paidOn: string }) {
  return runAction(async () => {
    await requireModuleAccess("Fees", "EDIT");
    const session = await auth();
    const schoolId = session!.user.schoolId!;
    if (!METHODS.includes(input.method)) throw new UserError("Choose a payment method.");
    const paidOn = parseDateOnly(input.paidOn);
    if (!paidOn) throw new UserError("Enter the date the payment was received.");
    if (isFutureDateIST(input.paidOn)) throw new UserError("The date received can't be in the future.");
    const lines = input.lines.map((l) => ({ key: String(l.key), amount: Number(l.amount) }));
    const referenceNo = input.referenceNo.trim() || null;

    const sdb = await getScopedDb();
    const student = await sdb.student.findUnique({ where: { id: input.studentId }, include: { class: true } });
    if (!student) throw new UserError("This student no longer exists. Please refresh the page.");
    const rule = await loadFineRule(sdb, schoolId);

    await sdb.$transaction(async (tx) => {
      // Two people recording for the same student at once take turns, so
      // the second one sees the first payment before it is checked.
      await tx.$queryRaw`SELECT id FROM students WHERE id = ${student.id} AND school_id = ${schoolId} FOR UPDATE`;
      const [instalments, adjustments] = await Promise.all([
        tx.feeInstalment.findMany({ where: { studentId: student.id }, include: { feeStructure: true, payments: true } }),
        tx.feeAdjustment.findMany({ where: { studentId: student.id }, include: { payments: true } }),
      ]);
      const dues = buildDues(instalments, adjustments, rule, paidOn);
      const problem = checkPaymentLines(dues, lines);
      if (problem) throw new UserError(problem);

      const byKey = new Map(dues.map((d) => [d.key, d]));
      for (const line of lines) {
        const due = byKey.get(line.key)!;
        await tx.feePayment.create({
          data: scopedCreateData<Prisma.FeePaymentUncheckedCreateInput>({
            studentId: student.id,
            feeInstalmentId: due.kind === "added" ? null : due.id,
            isLateFine: due.kind === "fine",
            feeAdjustmentId: due.kind === "added" ? due.id : null,
            amount: line.amount,
            method: input.method,
            referenceNo,
            paidOn,
            status: line.amount >= due.outstanding ? "PAID" : "PARTIAL",
          }),
        });
      }
      await tx.accountsTransaction.create({
        data: scopedCreateData<Prisma.AccountsTransactionUncheckedCreateInput>({
          date: paidOn,
          description: `Fee payment — ${studentName(student)} (${student.class.grade}-${student.class.section})`,
          category: "Fees",
          source: "AUTO_FEES",
          type: "INCOME",
          amount: round2(lines.reduce((s, l) => s + l.amount, 0)),
        }),
      });
      await syncStudentFees(tx, student.id, rule, paidOn);
    }, { timeout: 20_000 });

    revalidatePath("/app/fees");
    revalidatePath(`/app/students/${student.id}`);
    revalidatePath("/app/accounts");
    revalidatePath("/app/dashboard");
  }, "recordPayment");
}
