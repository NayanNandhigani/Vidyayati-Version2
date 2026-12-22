"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getScopedDb, scopedCreateData } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { requireFeature } from "@/lib/feature-flags";
import type { DiscountKind, DiscountValueType, Prisma } from "@prisma/client";
import { UserError, requireMoney, requirePercent, runAction } from "@/lib/action-result";
import { buildDues, round2 } from "@/lib/fee-dues";
import { loadFineRule, syncStudentFees } from "@/lib/fee-sync";
import { PLAN_HEADS } from "@/lib/fee-instalments";
import { todayISTDate } from "@/lib/ist";

async function schoolId() {
  const session = await auth();
  return session!.user.schoolId!;
}

/** The fee a discount reduces: "Tuition", "Transport", or "added:<added fee id>". */
export type DiscountTarget = string;

/**
 * Adds a discount to one fee the user picked (Nayan, 2026-12-22). It is
 * spread over that fee's unpaid terms straight away; terms already paid are
 * left as they are.
 */
export async function addFeeDiscount(studentId: string, target: DiscountTarget, kind: DiscountKind, valueType: DiscountValueType, value: number, note: string) {
  return runAction(async () => {
    await requireModuleAccess("Fees", "EDIT");
    const sid = await schoolId();
    await requireFeature(sid, "fees.discountsAndFines");
    if (valueType === "PERCENT") {
      if (requirePercent(value, "Discount") == null || value === 0) throw new UserError("Enter a discount percentage between 1 and 100.");
    } else {
      requireMoney(value, "Discount amount", { required: true, allowZero: false });
    }
    const sdb = await getScopedDb();
    await sdb.student.findUniqueOrThrow({ where: { id: studentId }, select: { id: true } });

    const adjustmentId = target.startsWith("added:") ? target.slice("added:".length) : null;
    let yearId: string | null = null;
    if (adjustmentId) {
      const fee = await sdb.feeAdjustment.findFirst({ where: { id: adjustmentId, studentId }, select: { id: true } });
      if (!fee) throw new UserError("That added fee no longer exists. Please refresh the page.");
    } else {
      if (!(PLAN_HEADS as readonly string[]).includes(target)) throw new UserError("Choose which fee this discount reduces.");
      const year = await sdb.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
      if (!year) throw new UserError("Set an active academic year in Settings first.");
      yearId = year.id;
    }

    const rule = await loadFineRule(sdb, sid);
    await sdb.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM students WHERE id = ${studentId} AND school_id = ${sid} FOR UPDATE`;
      const given = async () => {
        const [terms, added] = await Promise.all([
          tx.feeInstalment.aggregate({ where: { studentId }, _sum: { discountAmount: true } }),
          tx.feeAdjustment.aggregate({ where: { studentId }, _sum: { discountAmount: true } }),
        ]);
        return Number(terms._sum.discountAmount ?? 0) + Number(added._sum.discountAmount ?? 0);
      };
      const before = await given();
      await tx.feeDiscount.create({
        data: scopedCreateData<Prisma.FeeDiscountUncheckedCreateInput>({ studentId, kind, valueType, value, note: note.trim() || null, yearId, head: adjustmentId ? null : target, feeAdjustmentId: adjustmentId }),
      });
      await syncStudentFees(tx, studentId, rule, todayISTDate());
      if ((await given()) <= before) throw new UserError("Nothing is left to pay on that fee, so a discount can't reduce it.");
    }, { timeout: 20_000 });
    revalidatePath("/app/fees");
    revalidatePath(`/app/students/${studentId}`);
  }, "addFeeDiscount");
}

export async function removeFeeDiscount(discountId: string) {
  return runAction(async () => {
    await requireModuleAccess("Fees", "EDIT");
    const sid = await schoolId();
    const sdb = await getScopedDb();
    const rule = await loadFineRule(sdb, sid);
    const { studentId } = await sdb.feeDiscount.findUniqueOrThrow({ where: { id: discountId }, select: { studentId: true } });
    await sdb.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM students WHERE id = ${studentId} AND school_id = ${sid} FOR UPDATE`;
      await tx.feeDiscount.delete({ where: { id: discountId } });
      await syncStudentFees(tx, studentId, rule, todayISTDate());
    }, { timeout: 20_000 });
    revalidatePath("/app/fees");
    revalidatePath(`/app/students/${studentId}`);
  }, "removeFeeDiscount");
}

const MAX_STUDENTS_PER_FEE = 500;

/**
 * Adds a fee, named and priced by the user, to one or more students
 * (Nayan, 2026-12-22): how every fee other than Tuition and Transport is
 * charged. Not tied to a class plan or term.
 */
export async function addFeeToStudents(studentIds: string[], description: string, amount: number) {
  return runAction(async () => {
    await requireModuleAccess("Fees", "EDIT");
    const ids = Array.from(new Set(studentIds));
    const name = description.trim();
    if (!name) throw new UserError("Enter the fee's name, e.g. Exam fee.");
    if (name.length > 80) throw new UserError("Keep the fee's name to 80 characters or fewer.");
    requireMoney(amount, "Fee amount", { required: true, allowZero: false });
    if (ids.length === 0) throw new UserError("Select at least one student.");
    if (ids.length > MAX_STUDENTS_PER_FEE) throw new UserError(`Add the fee to at most ${MAX_STUDENTS_PER_FEE} students at a time.`);
    const sdb = await getScopedDb();
    // Tenant-scoped, so an id from another school is never found.
    const found = await sdb.student.count({ where: { id: { in: ids } } });
    if (found !== ids.length) throw new UserError("Some of the selected students no longer exist. Please refresh the page.");
    await sdb.$transaction(ids.map((studentId) => sdb.feeAdjustment.create({ data: scopedCreateData<Prisma.FeeAdjustmentUncheckedCreateInput>({ studentId, description: name, amount }) })));
    revalidatePath("/app/fees");
    revalidatePath("/app/students", "layout");
    return { added: ids.length };
  }, "addFeeToStudents");
}

export async function removeFeeAdjustment(adjustmentId: string) {
  return runAction(async () => {
    await requireModuleAccess("Fees", "EDIT");
    const sdb = await getScopedDb();
    const fee = await sdb.feeAdjustment.findUniqueOrThrow({ where: { id: adjustmentId }, select: { studentId: true, _count: { select: { payments: true } } } });
    if (fee._count.payments > 0) throw new UserError("A payment has been recorded against this fee, so it can't be removed.");
    await sdb.feeAdjustment.delete({ where: { id: adjustmentId } });
    revalidatePath("/app/fees");
    revalidatePath(`/app/students/${fee.studentId}`);
  }, "removeFeeAdjustment");
}

/** Waives whatever is owed today of one term's late fine. School Admin only. If the term is still unpaid, days after today are fined as usual. */
export async function waiveLateFine(instalmentId: string) {
  return runAction(async () => {
    const session = await auth();
    if (session!.user.role !== "SCHOOL_ADMIN") throw new UserError("Only a School Admin can waive a late fine.");
    const sdb = await getScopedDb();
    const rule = await loadFineRule(sdb, await schoolId());
    const fi = await sdb.feeInstalment.findUniqueOrThrow({ where: { id: instalmentId }, include: { feeStructure: true, payments: true } });
    const fine = buildDues([fi], [], rule, todayISTDate()).find((d) => d.kind === "fine");
    if (!fine || fine.outstanding <= 0) throw new UserError("There is no late fine left to waive.");
    await sdb.feeInstalment.update({ where: { id: instalmentId }, data: { lateFineWaived: round2(Number(fi.lateFineWaived) + fine.outstanding) } });
    revalidatePath("/app/fees");
    revalidatePath(`/app/students/${fi.studentId}`);
  }, "waiveLateFine");
}

/** A sibling-discount suggestion (10% flat, editable before saving) whenever the student has at least one sibling — reuses Batch 2's sibling detection, doesn't duplicate it. */
export async function suggestSiblingDiscount(studentId: string) {
  const { getSiblings } = await import("../students/depth-actions");
  const siblings = await getSiblings(studentId);
  return siblings.length > 0;
}

export async function updateFeeSettings(latePerDay: number | null, lateGraceDays: number | null, gstNumber: string, gstRatePercent: number | null) {
  return runAction(async () => {
    const sid = await schoolId();
    await requireModuleAccess("Fees", "EDIT");
    requireMoney(latePerDay, "Late fine per day");
    if (lateGraceDays != null && (!Number.isInteger(lateGraceDays) || lateGraceDays < 0)) throw new UserError("Grace days must be a whole number of 0 or more.");
    requirePercent(gstRatePercent, "GST rate");
    const sdb = await getScopedDb();
    await sdb.school.update({
      where: { id: sid },
      data: { feeLateFinePerDay: latePerDay, feeLateFineGraceDays: lateGraceDays, gstNumber: gstNumber.trim() || null, gstRatePercent },
    });
    revalidatePath("/app/fees");
  }, "updateFeeSettings");
}
