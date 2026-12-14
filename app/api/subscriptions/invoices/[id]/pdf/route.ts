import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { db } from "@/lib/db";
import { requirePlatformModuleAccess } from "@/lib/permissions";
import { SubscriptionInvoiceDocument } from "@/lib/subscription-invoice-pdf";
import { subscriptionInvoiceNumber } from "@/lib/subscription-invoice-number";

// Downloadable PDF for one subscription invoice. Shows payments recorded so
// far and the balance, and reads "INVOICE / RECEIPT" once fully paid.
// Super Admin, or platform staff with at least VIEW on Subscriptions & Billing.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePlatformModuleAccess("Subscriptions & Billing", "VIEW");
  } catch {
    return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  }

  const { id } = await params;
  const inv = await db.subscriptionInvoice.findUnique({
    where: { id },
    include: { school: true, plan: true, payments: { orderBy: { paidOn: "asc" } } },
  });
  if (!inv) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const s = inv.school;
  const cityLine = [s.city, s.district, s.state, s.postalCode].filter(Boolean).join(", ");
  const invoiceNumber = subscriptionInvoiceNumber(s.code, inv.id);

  const buffer = await renderToBuffer(
    SubscriptionInvoiceDocument({
      invoiceNumber,
      createdAt: inv.createdAt,
      dueDate: inv.dueDate,
      billingPeriod: inv.billingPeriod,
      planName: inv.plan?.name ?? null,
      amount: Number(inv.amount),
      school: {
        name: s.name,
        code: s.code,
        addressLines: [s.addressLine, cityLine].filter((l): l is string => !!l),
        email: s.email,
        phone: s.phone,
      },
      payments: inv.payments.map((p) => ({ paidOn: p.paidOn, amount: Number(p.amount), method: p.method, referenceNo: p.referenceNo })),
    })
  );

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      // ?view=1 opens the PDF in the browser tab (for printing) instead of downloading it.
      "Content-Disposition": `${new URL(req.url).searchParams.get("view") === "1" ? "inline" : "attachment"}; filename="${invoiceNumber}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
