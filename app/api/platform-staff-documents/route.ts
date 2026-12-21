import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { deleteUploadedFile, saveUploadedFile } from "@/lib/storage";
import { MAX_STAFF_DOCUMENT_BYTES, STAFF_DOCUMENTS, isStaffDocumentType, sniffStaffDocumentType } from "@/lib/platform-staff-profile";

// A platform staff member uploads one of their own profile documents.
// A route handler rather than a server action because server actions
// accept only 1 MB bodies by default; files here can be up to 4 MB.
export async function POST(req: Request) {
  const session = await auth();
  if (session?.user.role !== "PLATFORM_STAFF") return NextResponse.json({ error: "Only platform staff can upload profile documents." }, { status: 403 });

  const profile = await db.platformStaffProfile.findUnique({ where: { userId: session.user.id }, select: { id: true, profileStatus: true } });
  if (!profile) return NextResponse.json({ error: "Your staff profile wasn't found." }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const docType = String(form?.get("docType") ?? "");
  const file = form?.get("file");
  if (!isStaffDocumentType(docType)) return NextResponse.json({ error: "Unknown document type." }, { status: 400 });
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  if (file.size > MAX_STAFF_DOCUMENT_BYTES) return NextResponse.json({ error: "File is too large. The limit is 4 MB." }, { status: 400 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const mimeType = sniffStaffDocumentType(bytes);
  if (!mimeType) return NextResponse.json({ error: "Upload a PDF, JPG or PNG file." }, { status: 400 });

  const def = STAFF_DOCUMENTS.find((d) => d.type === docType)!;
  const previous = def.multiple ? [] : await db.platformStaffDocument.findMany({ where: { staffId: profile.id, docType } });
  if (previous.some((p) => p.status === "VERIFIED")) {
    return NextResponse.json({ error: "This document is already verified. Ask Super Admin if it needs to change." }, { status: 400 });
  }

  let storagePath: string;
  try {
    ({ storagePath } = await saveUploadedFile(`platform-staff/${profile.id}`, file.name, bytes));
  } catch {
    return NextResponse.json({ error: "The file couldn't be saved. Please try again." }, { status: 500 });
  }

  await db.$transaction([
    ...previous.map((p) => db.platformStaffDocument.delete({ where: { id: p.id } })),
    db.platformStaffDocument.create({
      data: { staffId: profile.id, docType, originalName: file.name.slice(-200), mimeType, sizeBytes: file.size, storagePath },
    }),
    // A new file on a verified profile sends it back for review.
    ...(profile.profileStatus === "VERIFIED" ? [db.platformStaffProfile.update({ where: { id: profile.id }, data: { profileStatus: "SUBMITTED", profileVerifiedAt: null } })] : []),
  ]);
  await Promise.all(previous.map((p) => deleteUploadedFile(p.storagePath)));

  revalidatePath("/super-admin/my-profile");
  return NextResponse.json({ ok: true });
}
