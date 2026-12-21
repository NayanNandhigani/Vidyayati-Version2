import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { deleteUploadedFile, saveUploadedFile } from "@/lib/storage";
import { MAX_STAFF_DOCUMENT_BYTES, STAFF_DOCUMENTS, isStaffDocumentType, sniffStaffDocumentType } from "@/lib/school-staff-profile";

// Uploads one school staff application document (PAN card, identity proof,
// bank proof...). The School Admin can upload for any staff member of their
// school; a staff member only for themself. A route handler rather than a
// server action because server actions accept only 1 MB bodies by default;
// files here can be up to 4 MB.
export async function POST(req: Request) {
  const session = await auth();
  const role = session?.user.role;
  const schoolId = session?.user.schoolId;
  if (!session || !schoolId || (role !== "SCHOOL_ADMIN" && role !== "STAFF")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const staffId = String(form?.get("staffId") ?? "");
  const docType = String(form?.get("docType") ?? "");
  const file = form?.get("file");

  const staff =
    role === "SCHOOL_ADMIN"
      ? await db.staffProfile.findFirst({ where: { id: staffId, schoolId }, select: { id: true, profileStatus: true } })
      : await db.staffProfile.findFirst({ where: { userId: session.user.id, schoolId }, select: { id: true, profileStatus: true } });
  if (!staff) return NextResponse.json({ error: "Staff member not found." }, { status: 404 });

  if (!isStaffDocumentType(docType)) return NextResponse.json({ error: "Unknown document type." }, { status: 400 });
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (file.size > MAX_STAFF_DOCUMENT_BYTES) return NextResponse.json({ error: "File is too large. The limit is 4 MB." }, { status: 400 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = sniffStaffDocumentType(bytes);
  if (!mimeType) return NextResponse.json({ error: "Upload a PDF, JPG or PNG file." }, { status: 400 });

  const def = STAFF_DOCUMENTS.find((d) => d.type === docType)!;
  const previous = def.multiple ? [] : await db.staffProfileDocument.findMany({ where: { staffId: staff.id, schoolId, docType } });
  if (role === "STAFF" && previous.some((p) => p.status === "VERIFIED")) {
    return NextResponse.json({ error: "This document is already verified. Ask your School Admin if it needs to change." }, { status: 400 });
  }

  let storagePath: string;
  try {
    ({ storagePath } = await saveUploadedFile(`staff-profile-documents/${schoolId}/${staff.id}`, file.name, bytes));
  } catch {
    return NextResponse.json({ error: "The file couldn't be saved. Please try again." }, { status: 500 });
  }

  await db.$transaction([
    ...previous.map((p) => db.staffProfileDocument.delete({ where: { id: p.id } })),
    db.staffProfileDocument.create({
      data: { schoolId, staffId: staff.id, docType, originalName: file.name.slice(-200), mimeType, sizeBytes: file.size, storagePath },
    }),
    // A new file from the staff member on a verified profile sends it back for review.
    ...(role === "STAFF" && staff.profileStatus === "VERIFIED" ? [db.staffProfile.update({ where: { id: staff.id }, data: { profileStatus: "SUBMITTED", profileVerifiedAt: null } })] : []),
  ]);
  await Promise.all(previous.map((p) => deleteUploadedFile(p.storagePath).catch(() => undefined)));

  revalidatePath(`/app/employees/${staff.id}`);
  revalidatePath("/app/my-profile");
  return NextResponse.json({ ok: true });
}
