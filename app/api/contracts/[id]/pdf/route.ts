import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { db } from "@/lib/db";
import { requirePlatformModuleAccess } from "@/lib/permissions";
import { ContractDocument } from "@/lib/contract-pdf";

// Printable PDF of one school subscription contract.
// Super Admin, or platform staff with at least VIEW on Contracts.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformModuleAccess("Contracts", "VIEW");
  } catch {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  const { id } = await params;
  const c = await db.contract.findUnique({ where: { id }, include: { school: true } });
  if (!c) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const s = c.school;
  const cityLine = [s.city, s.district, s.state, s.postalCode].filter(Boolean).join(", ");

  const buffer = await renderToBuffer(
    ContractDocument({
      contractNumber: c.contractNumber,
      status: c.status,
      billingCycle: c.billingCycle,
      annualFee: Number(c.annualFee),
      pricePerStudent: c.pricePerStudent == null ? null : Number(c.pricePerStudent),
      studentCount: c.studentCount,
      startDate: c.startDate,
      endDate: c.endDate,
      termsBody: c.termsBody,
      signatoryName: c.signatoryName,
      signatoryTitle: c.signatoryTitle,
      signedDate: c.signedDate,
      school: { name: s.name, code: s.code, addressLines: [s.addressLine, cityLine].filter((l): l is string => !!l) },
    })
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      // ?view=1 opens the PDF in the browser tab (for printing) instead of downloading it.
      "Content-Disposition": `${new URL(req.url).searchParams.get("view") === "1" ? "inline" : "attachment"}; filename="${c.contractNumber}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
