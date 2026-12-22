import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import AccessPresetsEditor from "./AccessPresetsEditor";

export default async function AccessPresetsPage() {
  const session = await auth();
  if (session?.user.role !== "SUPER_ADMIN") redirect("/super-admin/dashboard");

  const presets = await db.accessPreset.findMany({ orderBy: { name: "asc" }, include: { modules: true, _count: { select: { grants: true } } } });
  return (
    <div style={{ padding: "28px 36px", display: "flex", flexDirection: "column", gap: 18 }}>
      <AccessPresetsEditor
        presets={presets.map((p) => ({ id: p.id, name: p.name, heldBy: p._count.grants, modules: p.modules.map((m) => ({ moduleName: m.moduleName, accessLevel: m.accessLevel })) }))}
      />
    </div>
  );
}
