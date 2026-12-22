// Small pure helpers for the four home pages (app/app/dashboard).
import { formatINR } from "./format";
import { round2, type Due } from "./fee-dues";
import { daysFromTodayIST, formatIST, istDateString, todayISTDate } from "./ist";

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const dayMonth = (date: string | Date) => formatIST(date, { day: "numeric", month: "long" });

/** The parent's "Fees due" card: what is owed now, or else what comes next. */
export function parentFeeSummary(dues: Due[], today: string): { value: string; note: string } {
  const open = dues.filter((d) => d.outstanding > 0);
  // Fees added by hand have no due date, so they count as due now.
  const now = open.filter((d) => d.kind === "added" || d.date <= today);
  if (now.length > 0) {
    const overdue = now.filter((d) => d.overdue).map((d) => d.date).sort();
    const value = formatINR(round2(now.reduce((s, d) => s + d.outstanding, 0)));
    if (overdue.length > 0) return { value, note: `Overdue since ${dayMonth(overdue[0]!)}` };
    return { value, note: now.some((d) => d.kind === "term") ? "Due today" : now.length === 1 ? now[0]!.label : "Fees added by the school" };
  }
  const nextDate = open.map((d) => d.date).sort()[0];
  if (!nextDate) return { value: "Nothing due", note: dues.length > 0 ? "All fees are paid" : "No fees yet" };
  const amount = round2(open.filter((d) => d.date === nextDate).reduce((s, d) => s + d.outstanding, 0));
  return { value: "Nothing due", note: `Next is ${formatINR(amount)} on ${dayMonth(nextDate)}` };
}

/** "Due today", "Due tomorrow", "Due on Thursday, 24 December", or "Was due on ...". */
export function dueText(date: Date): string {
  const days = daysFromTodayIST(date);
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  const text = formatIST(date, { weekday: "long", day: "numeric", month: "long" });
  return days < 0 ? `Was due on ${text}` : `Due on ${text}`;
}

/** Names joined for a sentence, shortened when there are many: "4-B, 7-A and 9-C", "1-A, 1-B, 2-A and 9 more". */
export function nameList(names: string[], max = 4): string {
  if (names.length <= 1) return names[0] ?? "";
  const shown = names.length > max ? names.slice(0, max - 1) : names.slice(0, -1);
  return `${shown.join(", ")} and ${names.length > max ? `${names.length - shown.length} more` : names[names.length - 1]}`;
}

/** Midnight in India on the Monday of this week. */
export function weekStartIST(now: Date = new Date()): Date {
  const today = todayISTDate(now);
  const sinceMonday = (today.getUTCDay() + 6) % 7;
  return new Date(`${new Date(today.getTime() - sinceMonday * 86_400_000).toISOString().slice(0, 10)}T00:00:00+05:30`);
}

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

/** Today's timetable column in India, or null on a Sunday. */
export function todayColumnIST(now: Date = new Date()): Exclude<(typeof DAYS)[number], "SUN"> | null {
  const day = DAYS[new Date(`${istDateString(now)}T00:00:00Z`).getUTCDay()]!;
  return day === "SUN" ? null : day;
}
