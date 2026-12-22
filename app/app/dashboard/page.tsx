import { auth } from "@/auth";
import AdminHome from "./AdminHome";
import ParentHome from "./ParentHome";
import StaffHome from "./StaffHome";

// Home: a different page for each kind of user (Nayan, 2026-12-22).
export default async function HomePage() {
  const session = await auth();
  const { id, role, schoolId, name } = session!.user;
  const user = { id, schoolId: schoolId!, name: name ?? "there" };
  if (role === "PARENT") return <ParentHome user={user} />;
  return role === "SCHOOL_ADMIN" ? <AdminHome user={user} /> : <StaffHome user={user} />;
}

export type HomeUser = { id: string; schoolId: string; name: string };
