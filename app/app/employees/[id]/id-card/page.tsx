import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { staffCardContext } from "@/lib/id-cards-server";
import PersonIdCard from "../../../PersonIdCard";

export default async function StaffIdCardPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (session!.user.role !== "SCHOOL_ADMIN") redirect("/app/dashboard");
  const { id } = await params;
  const sdb = await getScopedDb();
  if (!(await sdb.staffProfile.findUnique({ where: { id }, select: { id: true } }))) notFound();
  const card = await staffCardContext(sdb, session!.user.schoolId!, id);
  return <PersonIdCard sdb={sdb} audience="STAFF" backHref={`/app/employees/${id}`} card={card} />;
}
