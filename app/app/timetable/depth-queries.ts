import { getScopedDb } from "@/lib/tenant-db";

// Read-only helpers for server components. Deliberately NOT a "use server"
// file: anything exported from a "use server" file becomes an endpoint the
// browser can call directly, skipping the page's own access checks. Keeping
// these here means only server code that has already checked access can
// call them (security review, 2026-12).

/** Periods-per-week per teacher, for a simple workload view — no schema needed, just a group-by. */
export async function getTeacherWorkload() {
  const sdb = await getScopedDb();
  const slots = await sdb.timetableSlot.findMany({ include: { staff: { include: { user: true } } } });
  const byStaff = new Map<string, { name: string; count: number }>();
  for (const s of slots) {
    const entry = byStaff.get(s.staffId) ?? { name: s.staff.user.name, count: 0 };
    entry.count += 1;
    byStaff.set(s.staffId, entry);
  }
  return [...byStaff.values()].sort((a, b) => b.count - a.count);
}
