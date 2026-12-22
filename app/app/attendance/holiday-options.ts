import type { AcademicYear } from "@prisma/client";
import type { ClassRef } from "@/lib/holidays";
import { dateOnlyString } from "@/lib/ist";
import type { YearOption } from "./HolidayForm";

/** Grades in number order (5, 6, 10), then section. */
export const sortClasses = (classes: ClassRef[]): ClassRef[] => [...classes].sort((a, b) => a.grade.localeCompare(b.grade, "en", { numeric: true }) || a.section.localeCompare(b.section));

export const toYearOptions = (years: AcademicYear[]): YearOption[] => years.map((y) => ({ id: y.id, label: y.label, startDate: dateOnlyString(y.startDate), endDate: dateOnlyString(y.endDate), isCurrent: y.isCurrent }));
