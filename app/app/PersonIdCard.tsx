import Link from "next/link";
import type { IdCardAudience } from "@prisma/client";
import type { ScopedDb } from "@/lib/tenant-db";
import IdCardFace, { IdCardPrintStyle } from "@/components/IdCardFace";
import PrintIdCardButton from "@/components/PrintIdCardButton";

/**
 * One person's ID card, ready to print, on the template the Super Admin set
 * active for this school. Schools print but can't change the design (Nayan,
 * 2026-12-22).
 */
export default async function PersonIdCard({
  sdb,
  audience,
  backHref,
  card,
}: {
  sdb: ScopedDb;
  audience: IdCardAudience;
  backHref: string;
  card: { ctx: Record<string, string>; photoPath: string | null };
}) {
  const template = await sdb.idCardTemplate.findFirst({ where: { audience, isActive: true }, include: { elements: { orderBy: { zIndex: "asc" } } } });

  return (
    <div style={{ padding: "26px 34px", display: "flex", flexDirection: "column", gap: 18 }}>
      <Link href={backHref} style={{ fontSize: 12.5, color: "var(--muted)", textDecoration: "none" }}>
        ← Back to profile
      </Link>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div className="disp" style={{ fontSize: 21 }}>
          ID card
        </div>
        {template && <PrintIdCardButton />}
      </div>
      {template ? (
        <div className="card" style={{ padding: 26, display: "flex", overflowX: "auto" }}>
          <IdCardFace orientation={template.orientation} backgroundColor={template.backgroundColor} elements={template.elements} mergeCtx={card.ctx} photoPath={card.photoPath} />
        </div>
      ) : (
        <div className="card" style={{ padding: 26, fontSize: 13, color: "var(--muted)" }}>
          No {audience === "STAFF" ? "staff" : "student"} ID card design is active for your school yet. Please ask Vidya Yati to set one.
        </div>
      )}
      <IdCardPrintStyle />
    </div>
  );
}
