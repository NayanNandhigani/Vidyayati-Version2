"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { scopedCreateData, type ScopedDb } from "@/lib/tenant-db";
import { getSchoolToolsDb } from "@/lib/school-tools";
import { calculateExamResults } from "@/lib/domain/exam-results";
import { GRADE_SCALE_PRESETS } from "@/lib/grade-scales";
import { runAction } from "@/lib/action-result";

export type FormState = { error?: string; success?: boolean };

export async function createGradeScale(schoolId: string, _prevState: FormState, formData: FormData): Promise<FormState> {
  const sdb = await getSchoolToolsDb(schoolId);

  const name = formData.get("name");
  if (typeof name !== "string" || !name.trim()) return { error: "Scale name is required." };

  await sdb.gradeScale.create({
    data: scopedCreateData<Prisma.GradeScaleUncheckedCreateInput>({ name: name.trim(), isActive: false }),
  });

  revalidatePath(`/super-admin/schools/${schoolId}`);
  return { success: true };
}

// One active GradeScale per school — same "unset all, then set one" shape
// as setCurrentYear() above, applied to GradeScale.isActive. Also points
// the current AcademicYear at this scale, since that's what
// ExamMarksGrid/ParentExamsView actually read to compute a grade.
export async function setActiveGradeScale(schoolId: string, scaleId: string) {
  const sdb = await getSchoolToolsDb(schoolId);

  await sdb.$transaction([
    sdb.gradeScale.updateMany({ data: { isActive: false }, where: {} }),
    sdb.gradeScale.update({ where: { id: scaleId }, data: { isActive: true } }),
    sdb.academicYear.updateMany({ where: { isCurrent: true }, data: { gradeScaleId: scaleId } }),
  ]);
  await recalculateCurrentYearResults(sdb);

  revalidatePath(`/super-admin/schools/${schoolId}`);
  revalidatePath("/app/exams");
}

/** Stored results carry a grade, so changing the active scale recalculates this year's exams. */
async function recalculateCurrentYearResults(sdb: ScopedDb) {
  const year = await sdb.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
  if (!year) return;
  const exams = await sdb.exam.findMany({ where: { yearId: year.id }, select: { id: true } });
  for (const e of exams) await calculateExamResults(e.id, sdb);
}

/** Adds one of the built-in grade scales (CBSE 9-point, Simple A+ to E) and, by default, makes it the active scale. */
export async function addPresetGradeScale(schoolId: string, presetKey: string, makeActive = true): Promise<{ error?: string }> {
  const sdb = await getSchoolToolsDb(schoolId);
  const preset = GRADE_SCALE_PRESETS.find((p) => p.key === presetKey);
  if (!preset) return { error: "Pick one of the built-in scales." };
  const result = await runAction(async () => {
    let scale = await sdb.gradeScale.findFirst({ where: { name: preset.name }, select: { id: true } });
    if (!scale) {
      scale = await sdb.$transaction(async (tx) => {
        const created = await tx.gradeScale.create({ data: scopedCreateData<Prisma.GradeScaleUncheckedCreateInput>({ name: preset.name, isActive: false }), select: { id: true } });
        await tx.gradeBand.createMany({
          data: preset.bands.map((b) => scopedCreateData<Prisma.GradeBandCreateManyInput>({ scaleId: created.id, label: b.label, minPercent: b.minPercent, maxPercent: b.maxPercent, remark: b.remark ?? null })),
        });
        return created;
      });
    }
    if (makeActive) await setActiveGradeScale(schoolId, scale.id);
    return {};
  }, "addPresetGradeScale");
  revalidatePath(`/super-admin/schools/${schoolId}`);
  return result.ok === true ? {} : { error: result.error };
}

/** The overall result shown when a student fails a subject (default "Needs improvement"). */
export async function saveExamFailLabel(schoolId: string, label: string): Promise<{ error?: string }> {
  const sdb = await getSchoolToolsDb(schoolId);
  const trimmed = label.trim();
  if (trimmed.length > 40) return { error: "Keep the label under 40 characters." };
  await sdb.school.update({ where: { id: schoolId }, data: { examFailLabel: trimmed || null } });
  revalidatePath(`/super-admin/schools/${schoolId}`);
  revalidatePath("/app/exams");
  return {};
}

export async function createGradeBand(schoolId: string, _prevState: FormState, formData: FormData): Promise<FormState> {
  const sdb = await getSchoolToolsDb(schoolId);

  const scaleId = formData.get("scaleId");
  const label = formData.get("label");
  const minPercent = formData.get("minPercent");
  const maxPercent = formData.get("maxPercent");
  const remark = formData.get("remark");

  if (typeof scaleId !== "string" || !scaleId) return { error: "Missing grade scale." };
  if (typeof label !== "string" || !label.trim()) return { error: "Band label is required." };
  if (typeof minPercent !== "string" || !minPercent || typeof maxPercent !== "string" || !maxPercent) {
    return { error: "Enter both a minimum and maximum percentage." };
  }
  const min = Number(minPercent);
  const max = Number(maxPercent);
  if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max > 100 || min > max) {
    return { error: "Enter a valid percentage range (0–100, min ≤ max)." };
  }

  const scale = await sdb.gradeScale.findUnique({ where: { id: scaleId }, select: { id: true } });
  if (!scale) return { error: "That grade scale could not be found." };

  await sdb.gradeBand.create({
    data: scopedCreateData<Prisma.GradeBandUncheckedCreateInput>({
      scaleId,
      label: label.trim(),
      minPercent: min,
      maxPercent: max,
      remark: typeof remark === "string" && remark.trim() ? remark.trim() : null,
    }),
  });

  revalidatePath(`/super-admin/schools/${schoolId}`);
  revalidatePath("/app/exams");
  return { success: true };
}

export async function deleteGradeBand(schoolId: string, bandId: string) {
  const sdb = await getSchoolToolsDb(schoolId);
  await sdb.gradeBand.delete({ where: { id: bandId } }).catch(() => {});
  revalidatePath(`/super-admin/schools/${schoolId}`);
  revalidatePath("/app/exams");
}
