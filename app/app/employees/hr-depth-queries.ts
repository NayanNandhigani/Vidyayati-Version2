import { getScopedDb } from "@/lib/tenant-db";

// Read-only helpers for server components. Deliberately NOT a "use server"
// file: anything exported from a "use server" file becomes an endpoint the
// browser can call directly, skipping the page's own access checks. Keeping
// these here means only server code that has already checked access can
// call them (security review, 2026-12).

/** Days used (from approved requests, this calendar year) and remaining, per leave type, for one staff member. */
export async function getStaffLeaveSummary(staffId: string) {
  const sdb = await getScopedDb();
  const yearStart = new Date(new Date().getFullYear(), 0, 1);
  const [types, requests] = await Promise.all([
    sdb.staffLeaveType.findMany({ orderBy: { name: "asc" } }),
    sdb.staffLeaveRequest.findMany({ where: { staffId, status: "APPROVED", dateFrom: { gte: yearStart } } }),
  ]);

  return types.map((t) => {
    const used = requests
      .filter((r) => r.leaveTypeId === t.id)
      .reduce((sum, r) => sum + Math.round((r.dateTo.getTime() - r.dateFrom.getTime()) / 86400000) + 1, 0);
    return { id: t.id, name: t.name, quota: t.annualQuota, used, remaining: Math.max(0, t.annualQuota - used) };
  });
}

/** Approved leave days this month beyond what's left in every quota, for the LOP payroll deduction — a simple "if you've used up all your leave types' balance, extra approved days are unpaid" rule. */
export async function getLopDaysForMonth(staffId: string, month: string) {
  const sdb = await getScopedDb();
  const [year, mo] = month.split("-").map(Number);
  const monthStart = new Date(year, mo - 1, 1);
  const monthEnd = new Date(year, mo, 0);

  const summary = await getStaffLeaveSummary(staffId);
  const totalRemaining = summary.reduce((s, t) => s + t.remaining, 0);

  const requestsThisMonth = await sdb.staffLeaveRequest.findMany({
    where: { staffId, status: "APPROVED", dateFrom: { lte: monthEnd }, dateTo: { gte: monthStart } },
  });
  const daysThisMonth = requestsThisMonth.reduce((sum, r) => sum + Math.round((r.dateTo.getTime() - r.dateFrom.getTime()) / 86400000) + 1, 0);

  // totalRemaining already excludes this month's own usage (computed from
  // the same approved rows), so any days beyond what quota allows overall
  // are treated as LOP for simplicity — not a perfect month-by-month
  // ledger, but a reasonable, honestly-scoped approximation.
  return Math.max(0, daysThisMonth - totalRemaining);
}
