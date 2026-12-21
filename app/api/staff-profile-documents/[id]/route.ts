import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { readUploadedFile } from "@/lib/storage";

// Serves a school staff application document. Only the School Admin of that
// school or the staff member it belongs to can open it (Nayan, 2026-12-21):
// these include PAN cards, ID proofs and bank proofs.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user.schoolId) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { id } = await params;
  const doc = await db.staffProfileDocument.findFirst({ where: { id, schoolId: session.user.schoolId }, include: { staff: { select: { userId: true } } } });
  const allowed = doc && (session.user.role === "SCHOOL_ADMIN" || (session.user.role === "STAFF" && doc.staff.userId === session.user.id));
  if (!doc || !allowed) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const bytes = await readUploadedFile(doc.storagePath).catch(() => null);
  if (!bytes) return NextResponse.json({ error: "File is missing from storage." }, { status: 404 });

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": doc.mimeType,
      "Content-Disposition": `inline; filename="${doc.originalName.replace(/["\r\n]/g, "_")}"`,
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
