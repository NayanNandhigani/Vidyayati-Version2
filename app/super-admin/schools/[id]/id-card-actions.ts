"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, IdCardAudience, IdCardOrientation, IdCardElementType } from "@prisma/client";
import { scopedCreateData } from "@/lib/tenant-db";
import { getSchoolToolsDb } from "@/lib/school-tools";
import { savePersonPhoto } from "@/lib/person-photo";
import { saveUploadedFile, deleteUploadedFile } from "@/lib/storage";
import { CARD_SIZE } from "@/lib/id-cards";
import { studentCardContext, staffCardContext } from "@/lib/id-cards-server";

const toolsPath = (schoolId: string) => `/super-admin/schools/${schoolId}`;
const editorPath = (schoolId: string, templateId: string) => `/super-admin/schools/${schoolId}/id-cards/${templateId}`;

// A blank canvas reads like a stub — every new template starts with a
// small, sensible starter layout the admin can then drag around, matching
// the old prototype's look (photo top-left, name + id below it) rather
// than an empty rectangle.
function starterElements(audience: IdCardAudience): Array<Omit<Prisma.IdCardElementUncheckedCreateInput, "templateId">> {
  const nameToken = audience === "STAFF" ? "{{staffName}}" : "{{studentName}}";
  const idToken = audience === "STAFF" ? "{{designation}}" : "{{admissionNo}}";
  return [
    { type: IdCardElementType.TEXT, x: 14, y: 12, width: 200, height: 22, text: "{{schoolName}}", fontSize: 13, fontWeight: 700, color: "#ffffff" },
    { type: IdCardElementType.PHOTO, x: 14, y: 44, width: 72, height: 72, shapeKind: "rectangle", backgroundColor: "#ffffff", borderRadius: 8 },
    { type: IdCardElementType.TEXT, x: 96, y: 50, width: 220, height: 24, text: nameToken, fontSize: 15, fontWeight: 700, color: "#ffffff" },
    { type: IdCardElementType.TEXT, x: 96, y: 76, width: 220, height: 18, text: idToken, fontSize: 11, color: "#ffffff", fontFamily: "'IBM Plex Mono', monospace" },
  ];
}

export async function createIdCardTemplate(schoolId: string, name: string, audience: IdCardAudience, orientation: IdCardOrientation) {
  const sdb = await getSchoolToolsDb(schoolId);

  const template = await sdb.idCardTemplate.create({
    data: scopedCreateData<Prisma.IdCardTemplateUncheckedCreateInput>({
      name: name.trim() || "Untitled template",
      audience,
      orientation,
      backgroundColor: "#e08a2c",
    }),
  });

  for (const el of starterElements(audience)) {
    await sdb.idCardElement.create({ data: { ...el, templateId: template.id } });
  }

  revalidatePath(toolsPath(schoolId));
  redirect(editorPath(schoolId, template.id));
}

export async function deleteIdCardTemplate(schoolId: string, id: string) {
  const sdb = await getSchoolToolsDb(schoolId);

  const elements = await sdb.idCardElement.findMany({ where: { templateId: id } });
  await Promise.all(elements.map((e) => (e.imagePath ? deleteUploadedFile(e.imagePath) : Promise.resolve())));
  await sdb.idCardTemplate.delete({ where: { id } });

  revalidatePath(toolsPath(schoolId));
}

export async function setActiveTemplate(schoolId: string, id: string) {
  const sdb = await getSchoolToolsDb(schoolId);

  const template = await sdb.idCardTemplate.findUniqueOrThrow({ where: { id } });
  await sdb.idCardTemplate.updateMany({ where: { audience: template.audience, isActive: true }, data: { isActive: false } });
  await sdb.idCardTemplate.update({ where: { id }, data: { isActive: true } });

  revalidatePath(toolsPath(schoolId));
}

export async function renameTemplate(schoolId: string, id: string, name: string) {
  const sdb = await getSchoolToolsDb(schoolId);
  await sdb.idCardTemplate.update({ where: { id }, data: { name: name.trim() || "Untitled template" } });
  revalidatePath(editorPath(schoolId, id));
}

export async function updateTemplateBackground(schoolId: string, id: string, backgroundColor: string) {
  const sdb = await getSchoolToolsDb(schoolId);
  await sdb.idCardTemplate.update({ where: { id }, data: { backgroundColor } });
  revalidatePath(editorPath(schoolId, id));
}

export async function updateTemplateOrientation(schoolId: string, id: string, orientation: IdCardOrientation) {
  const sdb = await getSchoolToolsDb(schoolId);
  const { width, height } = CARD_SIZE[orientation];
  const prevOrientation = orientation === "HORIZONTAL" ? "VERTICAL" : "HORIZONTAL";
  const prevSize = CARD_SIZE[prevOrientation];

  await sdb.idCardTemplate.update({ where: { id }, data: { orientation } });

  // Rescale every element proportionally so flipping orientation doesn't
  // leave elements hanging off the edge of the now-narrower/shorter card.
  const elements = await sdb.idCardElement.findMany({ where: { templateId: id } });
  const scaleX = width / prevSize.width;
  const scaleY = height / prevSize.height;
  await Promise.all(
    elements.map((e) =>
      sdb.idCardElement.update({
        where: { id: e.id },
        data: {
          x: Math.round(e.x * scaleX),
          y: Math.round(e.y * scaleY),
          width: Math.round(e.width * scaleX),
          height: Math.round(e.height * scaleY),
        },
      })
    )
  );

  revalidatePath(editorPath(schoolId, id));
}

const DEFAULT_CONTENT: Record<IdCardElementType, { text?: string; width: number; height: number; fontSize?: number; shapeKind?: string }> = {
  TEXT: { text: "New text", width: 140, height: 22, fontSize: 12 },
  IMAGE: { width: 80, height: 40 },
  PHOTO: { width: 72, height: 72, shapeKind: "rectangle" },
  SHAPE: { width: 60, height: 60, shapeKind: "rectangle" },
  BARCODE: { text: "{{admissionNo}}", width: 60, height: 60 },
};

export async function addIdCardElement(schoolId: string, templateId: string, type: IdCardElementType, box: { x: number; y: number }) {
  const sdb = await getSchoolToolsDb(schoolId);
  const defaults = DEFAULT_CONTENT[type];

  await sdb.idCardElement.create({
    data: {
      templateId,
      type,
      x: box.x,
      y: box.y,
      width: defaults.width,
      height: defaults.height,
      text: defaults.text,
      fontSize: defaults.fontSize,
      shapeKind: defaults.shapeKind,
      backgroundColor: type === "SHAPE" || type === "PHOTO" ? "#e2e8f0" : null,
      borderColor: type === "SHAPE" ? "#94765a" : null,
      borderWidth: type === "SHAPE" ? 0 : null,
      borderRadius: type === "SHAPE" || type === "PHOTO" ? 8 : null,
    },
  });

  revalidatePath(editorPath(schoolId, templateId));
}

export async function updateIdCardElementBox(schoolId: string, templateId: string, id: string, box: { x: number; y: number; width: number; height: number }) {
  const sdb = await getSchoolToolsDb(schoolId);
  await sdb.idCardElement.update({ where: { id }, data: box });
  revalidatePath(editorPath(schoolId, templateId));
}

export async function updateIdCardElementText(schoolId: string, templateId: string, id: string, text: string) {
  const sdb = await getSchoolToolsDb(schoolId);
  await sdb.idCardElement.update({ where: { id }, data: { text } });
  revalidatePath(editorPath(schoolId, templateId));
}

export async function updateIdCardElementStyle(
  schoolId: string,
  templateId: string,
  id: string,
  style: {
    fontSize?: number;
    fontFamily?: string;
    fontWeight?: number;
    italic?: boolean;
    textAlign?: string;
    color?: string;
    backgroundColor?: string;
    shapeKind?: string;
    borderColor?: string;
    borderWidth?: number;
    borderRadius?: number;
  }
) {
  const sdb = await getSchoolToolsDb(schoolId);
  await sdb.idCardElement.update({ where: { id }, data: style });
  revalidatePath(editorPath(schoolId, templateId));
}

export async function replaceIdCardElementImage(schoolId: string, templateId: string, id: string, formData: FormData) {
  const sdb = await getSchoolToolsDb(schoolId);

  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return;

  const existing = await sdb.idCardElement.findUnique({ where: { id } });
  const bytes = Buffer.from(await file.arrayBuffer());
  const { storagePath } = await saveUploadedFile(`idcards/${schoolId}`, file.name, bytes);
  if (existing?.imagePath) await deleteUploadedFile(existing.imagePath);

  await sdb.idCardElement.update({ where: { id }, data: { imagePath: storagePath } });
  revalidatePath(editorPath(schoolId, templateId));
}

export async function deleteIdCardElement(schoolId: string, templateId: string, id: string) {
  const sdb = await getSchoolToolsDb(schoolId);

  const existing = await sdb.idCardElement.findUnique({ where: { id } });
  if (existing?.imagePath) await deleteUploadedFile(existing.imagePath);
  await sdb.idCardElement.delete({ where: { id } });

  revalidatePath(editorPath(schoolId, templateId));
}

// ---- Preview-with-a-real-person + setting their photo ----

export async function listStudentsForPreview(schoolId: string) {
  const sdb = await getSchoolToolsDb(schoolId);
  const students = await sdb.student.findMany({
    where: { status: "ACTIVE" },
    include: { class: true },
    orderBy: [{ firstName: "asc" }],
    take: 500,
  });
  return students.map((s) => ({ id: s.id, label: `${s.firstName} ${s.surname} — Grade ${s.class.grade}-${s.class.section} (${s.admissionNo})` }));
}

export async function listStaffForPreview(schoolId: string) {
  const sdb = await getSchoolToolsDb(schoolId);
  const staff = await sdb.staffProfile.findMany({ include: { user: true }, orderBy: { user: { name: "asc" } }, take: 500 });
  return staff.map((s) => ({ id: s.id, label: `${s.user.name}${s.designation ? " — " + s.designation : ""}` }));
}

export async function getStudentCardContext(schoolId: string, studentId: string) {
  return studentCardContext(await getSchoolToolsDb(schoolId), schoolId, studentId);
}

export async function getStaffCardContext(schoolId: string, staffId: string) {
  return staffCardContext(await getSchoolToolsDb(schoolId), schoolId, staffId);
}

export async function setStudentPhoto(schoolId: string, studentId: string, formData: FormData) {
  await savePersonPhoto(await getSchoolToolsDb(schoolId), schoolId, "STUDENT", studentId, formData);
}

export async function setStaffPhoto(schoolId: string, staffId: string, formData: FormData) {
  await savePersonPhoto(await getSchoolToolsDb(schoolId), schoolId, "STAFF", staffId, formData);
}
