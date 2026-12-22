import type { Prisma } from "@prisma/client";
import type { ScopedDb } from "./tenant-db";
import { scopedCreateData } from "./tenant-db";
import { busTermAmounts, splitProportionally } from "./fee-dues";
import { syncStudentDiscounts } from "./fee-sync";

// The only fees billed in terms (Nayan, 2026-12-22). Tuition is set per
// class in Academic Management and splits the student's charged fee (or the
// class fee). Transport is set only in the Transport section: one list of
// terms for the whole school, over which each stop's yearly fee is split
// equally. Its terms are stored as FeeStructure rows on every class because
// an instalment belongs to one, but no class has its own. Every other fee (exam,
// admission, hostel...) is added to the students it applies to, by name and
// amount, as a FeeAdjustment. Instalments left over from any other plan
// head are never created, changed or removed here.
export const PLAN_HEADS = ["Tuition", "Transport"] as const;
const isPlanHead = (head: string) => (PLAN_HEADS as readonly string[]).includes(head);

export type InstalmentPlanResult = {
  studentsConsidered: number;
  instalmentsCreated: number;
  instalmentsUpdated: number;
  instalmentsRemoved: number;
  flagged: { studentId: string; studentName: string }[];
};

async function computeAndApply(sdb: ScopedDb, classId: string, yearId: string, opts: { studentId?: string; dryRun: boolean }): Promise<InstalmentPlanResult> {
  if (!opts.dryRun) await copyBusTermsToClass(sdb, classId, yearId);
  const cls = await sdb.class.findUniqueOrThrow({ where: { id: classId }, select: { grade: true } });
  const [structures, classFeeDefault, students] = await Promise.all([
    sdb.feeStructure.findMany({ where: { classId, yearId, head: { in: [...PLAN_HEADS] } }, orderBy: [{ dueDate: "asc" }, { term: "asc" }] }),
    sdb.classFeeDefault.findUnique({ where: { yearId_grade: { yearId, grade: cls.grade } } }),
    sdb.student.findMany({
      where: { classId, status: "ACTIVE", ...(opts.studentId ? { id: opts.studentId } : {}) },
      select: {
        id: true,
        firstName: true,
        surname: true,
        chargedFee: true,
        transportAssignment: { select: { stop: { select: { feeAmount: true } } } },
        _count: { select: { feeDiscounts: true } },
      },
    }),
  ]);

  const result: InstalmentPlanResult = { studentsConsidered: students.length, instalmentsCreated: 0, instalmentsUpdated: 0, instalmentsRemoved: 0, flagged: [] };
  const studentIds = students.map((st) => st.id);

  // Every instalment these students already have for this academic year,
  // including ones from another class (a student who moved section keeps
  // the old section's instalments until they're reconciled here).
  const existing = await sdb.feeInstalment.findMany({
    where: { studentId: { in: studentIds }, feeStructure: { yearId, head: { in: [...PLAN_HEADS] } } },
    include: { payments: { select: { id: true }, take: 1 }, feeStructure: { select: { classId: true, head: true, term: true } } },
  });
  const inThisClass = existing.filter((e) => e.feeStructure.classId === classId);
  const fromOtherClass = existing.filter((e) => e.feeStructure.classId !== classId);
  const existingByKey = new Map(inThisClass.map((e) => [`${e.studentId}:${e.feeStructureId}`, e]));
  // A term already paid (even partly) in the student's previous class
  // stands in for the same head/term here, so moving section never bills
  // that term twice.
  const paidElsewhere = new Set(fromOtherClass.filter((e) => e.payments.length > 0).map((e) => `${e.studentId}:${e.feeStructure.head}:${e.feeStructure.term}`));

  const byHead = new Map<string, typeof structures>();
  for (const st of structures) byHead.set(st.head, [...(byHead.get(st.head) ?? []), st]);

  const toCreate: Prisma.FeeInstalmentUncheckedCreateInput[] = [];
  const toUpdate: { id: string; amount: number }[] = [];
  const wanted = new Set<string>(); // instalment keys that should exist after this run
  const flaggedStudents = new Map<string, string>();

  for (const student of students) {
    const effectiveTotal = student.chargedFee != null ? Number(student.chargedFee) : classFeeDefault ? Number(classFeeDefault.actualFee) : null;
    const studentName = `${student.firstName} ${student.surname}`;

    for (const [head, rows] of byHead) {
      let amounts: number[];
      if (head === "Transport") {
        if (!student.transportAssignment) continue;
        const stopFee = student.transportAssignment.stop.feeAmount;
        amounts = busTermAmounts(stopFee != null ? Number(stopFee) : null, rows.length);
      } else {
        if (effectiveTotal == null) continue; // no charged/actual fee set yet — nothing to bill
        amounts = splitProportionally(effectiveTotal, rows.map((r) => Number(r.amount)));
      }

      rows.forEach((row, i) => {
        const amount = amounts[i]!;
        if (amount <= 0) return;
        if (paidElsewhere.has(`${student.id}:${head}:${row.term}`)) return;

        const key = `${student.id}:${row.id}`;
        wanted.add(key);
        const existingRow = existingByKey.get(key);
        if (existingRow) {
          if (existingRow.payments.length > 0) {
            if (Number(existingRow.amount) !== amount) flaggedStudents.set(student.id, studentName);
            return;
          }
          if (Number(existingRow.amount) !== amount) toUpdate.push({ id: existingRow.id, amount });
        } else {
          toCreate.push(scopedCreateData<Prisma.FeeInstalmentUncheckedCreateInput>({ studentId: student.id, feeStructureId: row.id, amount }));
        }
      });
    }
  }

  // Unpaid instalments nobody should owe any more: left behind in a
  // previous section, or no longer due here (charged fee set to 0,
  // transport assignment removed). Paid ones are never removed —
  // they're the payment history.
  const toRemove = [
    ...fromOtherClass.filter((e) => e.payments.length === 0),
    ...inThisClass.filter((e) => e.payments.length === 0 && !wanted.has(`${e.studentId}:${e.feeStructureId}`)),
  ].map((e) => e.id);

  result.instalmentsCreated = toCreate.length;
  result.instalmentsUpdated = toUpdate.length;
  result.instalmentsRemoved = toRemove.length;
  result.flagged = Array.from(flaggedStudents, ([studentId, studentName]) => ({ studentId, studentName }));

  if (!opts.dryRun) {
    if (toRemove.length > 0) await sdb.feeInstalment.deleteMany({ where: { id: { in: toRemove } } });
    if (toCreate.length > 0) await sdb.feeInstalment.createMany({ data: toCreate });
    for (const u of toUpdate) await sdb.feeInstalment.update({ where: { id: u.id }, data: { amount: u.amount } });

    // Discounts are a share of the terms, so they follow the new amounts.
    for (const st of students) if (st._count.feeDiscounts > 0) await syncStudentDiscounts(sdb, st.id);
  }

  return result;
}

/** Dry run — how many instalments a generate/regenerate would create or update, and which students it would skip because they already have payments against a changed amount. Used for the "Generate / Regenerate instalments" confirmation preview. */
export async function previewInstalmentGeneration(sdb: ScopedDb, classId: string, yearId: string): Promise<InstalmentPlanResult> {
  return computeAndApply(sdb, classId, yearId, { dryRun: true });
}

/** Generates/refreshes fee instalments for every active student in a class, from that class's FeeStructure plan. Never rewrites an instalment that already has a payment against it. */
export async function generateInstalmentsForClass(sdb: ScopedDb, classId: string, yearId: string): Promise<InstalmentPlanResult> {
  return computeAndApply(sdb, classId, yearId, { dryRun: false });
}

/** Same as generateInstalmentsForClass, scoped to one newly admitted/transferred-in student. */
export async function generateInstalmentsForStudent(sdb: ScopedDb, studentId: string, classId: string, yearId: string): Promise<InstalmentPlanResult> {
  return computeAndApply(sdb, classId, yearId, { dryRun: false, studentId });
}

/**
 * Refreshes one student's instalments in their current class, e.g. after a
 * transport assignment changes. Transport is only billed to students on a
 * route, so without this an assign/unassign only showed up after someone
 * regenerated the whole class. Paid instalments are never touched; non-active students are skipped.
 */
export async function refreshInstalmentsForStudent(sdb: ScopedDb, studentId: string): Promise<InstalmentPlanResult | null> {
  const student = await sdb.student.findUnique({ where: { id: studentId }, select: { classId: true, class: { select: { yearId: true } } } });
  if (!student) return null;
  return generateInstalmentsForStudent(sdb, studentId, student.classId, student.class.yearId);
}

export type FeePlanTerm = { term: string; amount: number; dueDate: string };

export type BusFeeTerm = { term: string; dueDate: string };

/** The school's bus fee terms for a year, in billing order. */
export async function getBusFeeTerms(sdb: ScopedDb, yearId: string): Promise<BusFeeTerm[]> {
  const rows = await sdb.feeStructure.findMany({ where: { yearId, head: "Transport" }, orderBy: [{ dueDate: "asc" }, { term: "asc" }], select: { term: true, dueDate: true } });
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(r.term) && seen.add(r.term)).map((r) => ({ term: r.term, dueDate: r.dueDate.toISOString().slice(0, 10) }));
}

/** Gives a class added after the bus fee terms were saved the same terms as every other class. */
async function copyBusTermsToClass(sdb: ScopedDb, classId: string, yearId: string): Promise<void> {
  if ((await sdb.feeStructure.count({ where: { classId, yearId, head: "Transport" } })) > 0) return;
  const terms = await getBusFeeTerms(sdb, yearId);
  if (terms.length === 0) return;
  await sdb.feeStructure.createMany({
    data: terms.map((t) => scopedCreateData<Prisma.FeeStructureCreateManyInput>({ classId, yearId, head: "Transport", term: t.term, amount: 1, dueDate: new Date(t.dueDate) })),
    skipDuplicates: true,
  });
}

/** Saves the school's bus fee terms on every class of the year and refreshes the bus instalments. */
export async function applyBusFeeTerms(sdb: ScopedDb, yearId: string, terms: BusFeeTerm[]): Promise<InstalmentPlanResult | { error: string }> {
  return applyFeePlan(sdb, yearId, null, "Transport", terms.map((t) => ({ ...t, amount: 1 }))); // equal shares
}

/**
 * Saves one fee head's instalment plan for every section of a grade (or
 * every class of the year when `grade` is null) and
 * regenerates each student's instalments from it. Terms left out of
 * `terms` (removed or renamed in the editor) are deleted along with their
 * unpaid instalments — unless someone has already paid against them, in
 * which case nothing is changed and an error names the term.
 */
export async function applyFeePlan(sdb: ScopedDb, yearId: string, grade: string | null, head: string, terms: FeePlanTerm[]): Promise<InstalmentPlanResult | { error: string }> {
  if (!isPlanHead(head)) return { error: "Only Tuition and Transport are billed in terms. Use Add fee on the Fees page for any other fee." };
  const names = terms.map((t) => t.term.trim());
  const duplicate = names.find((n, i) => names.indexOf(n) !== i);
  if (duplicate) return { error: `"${duplicate}" appears twice. Each term needs a different name.` };

  const classes = await sdb.class.findMany({ where: { yearId, ...(grade !== null ? { grade } : {}) }, select: { id: true } });
  if (classes.length === 0) return { error: grade !== null ? `No sections exist for Class ${grade} yet.` : "Add your classes in Academic Management first." };
  const classIds = classes.map((c) => c.id);

  const dropped = await sdb.feeStructure.findMany({ where: { classId: { in: classIds }, yearId, head, term: { notIn: names } }, select: { id: true, term: true } });
  if (dropped.length > 0) {
    const paid = await sdb.feePayment.findMany({
      where: { feeInstalment: { feeStructureId: { in: dropped.map((d) => d.id) } } },
      select: { feeInstalment: { select: { feeStructure: { select: { term: true } } } } },
      distinct: ["feeInstalmentId"],
    });
    const paidTerms = Array.from(new Set(paid.map((p) => p.feeInstalment!.feeStructure.term)));
    if (paidTerms.length > 0) {
      return { error: `Payments have already been recorded against ${paidTerms.join(", ")}, so ${paidTerms.length === 1 ? "it" : "they"} can't be removed or renamed. Add ${paidTerms.length === 1 ? "it" : "them"} back to the plan and save again.` };
    }
    await sdb.feeStructure.deleteMany({ where: { id: { in: dropped.map((d) => d.id) } } }); // cascades to their (unpaid) instalments
  }

  for (const classId of classIds) {
    for (const t of terms) {
      const term = t.term.trim();
      await sdb.feeStructure.upsert({
        where: { classId_yearId_head_term: { classId, yearId, head, term } },
        update: { amount: t.amount, dueDate: new Date(t.dueDate) },
        create: scopedCreateData<Prisma.FeeStructureUncheckedCreateInput>({ classId, yearId, head, term, amount: t.amount, dueDate: new Date(t.dueDate) }),
      });
    }
  }

  return regenerateInstalments(sdb, yearId, classIds);
}

/** Regenerates instalments for every section of a grade, e.g. after its actual fee or instalment plan changes. */
export async function regenerateInstalmentsForGrade(sdb: ScopedDb, yearId: string, grade: string): Promise<InstalmentPlanResult> {
  const classes = await sdb.class.findMany({ where: { yearId, grade }, select: { id: true } });
  return regenerateInstalments(sdb, yearId, classes.map((c) => c.id));
}

async function regenerateInstalments(sdb: ScopedDb, yearId: string, classIds: string[]): Promise<InstalmentPlanResult> {
  const total: InstalmentPlanResult = { studentsConsidered: 0, instalmentsCreated: 0, instalmentsUpdated: 0, instalmentsRemoved: 0, flagged: [] };
  for (const classId of classIds) {
    const r = await generateInstalmentsForClass(sdb, classId, yearId);
    total.studentsConsidered += r.studentsConsidered;
    total.instalmentsCreated += r.instalmentsCreated;
    total.instalmentsUpdated += r.instalmentsUpdated;
    total.instalmentsRemoved += r.instalmentsRemoved;
    total.flagged.push(...r.flagged);
  }
  return total;
}
