/**
 * A half-day used to always count as 0 (fully absent) in every displayed
 * attendance rate — this is the one shared formula every screen that
 * shows an attendance % should call, using the school's configured
 * halfDayAttendanceWeight (default 0.5) instead of dropping half-days
 * from the numerator. Rounded to two decimals (21 of 23 days = 91.30).
 *
 * Pass counts from countWorkingDays() (lib/holidays.ts), so days that are
 * holidays or weekly offs are not in the total.
 */
export function attendancePercent(
  counts: { PRESENT: number; ABSENT: number; HALF_DAY: number },
  halfDayWeight = 0.5
): number | null {
  const total = counts.PRESENT + counts.ABSENT + counts.HALF_DAY;
  if (total === 0) return null;
  const weighted = counts.PRESENT + counts.HALF_DAY * halfDayWeight;
  return Math.round((weighted / total) * 10000) / 100;
}

/** 91.3 -> "91.30%": attendance percentages always show two decimals. */
export function formatAttendancePercent(pct: number): string {
  return `${pct.toFixed(2)}%`;
}
