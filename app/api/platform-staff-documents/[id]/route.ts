import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import { readUploadedFile } from "@/lib/storage";

// Serves a platform staff profile document. Only a Super Admin or the
// employee who uploaded it can open it (Nayan, 2026-12-21): these include
// PAN cards, ID proofs and bank proofs.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const { id } = await params;
  const doc = await db.platformStaffDocument.findUnique({ where: { id }, include: { staff: { select: { userId: true } } } });
  const allowed = doc && (session.user.role === "SUPER_ADMIN" || (session.user.role === "PLATFORM_STAFF" && doc.staff.userId === session.user.id));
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
