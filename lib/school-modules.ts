// The school-level modules a Super Admin can switch on or off per school
// (School.disabledModules). One list shared by the Super Admin toggle grid
// and the server action that saves it, so the two can't drift apart again:
// the grid used to show Hostel while the action rejected it as "Unknown
// module", and Inventory was missing from both.
//
// Names must match the `module` values in components/sidebar-config.ts and
// the names passed to requireModuleAccess().
export const SCHOOL_MODULES = [
  "Students",
  "Employees",
  "Attendance",
  "Exams",
  "Homework",
  "Timetable",
  "Fees",
  "Accounts",
  "Admissions",
  "Transport",
  "Hostel",
  "Library",
  "Inventory",
  "Events",
  "Certificates",
  "Communication",
  "Reports",
] as const;

export type SchoolModule = (typeof SCHOOL_MODULES)[number];

export function isSchoolModule(name: string): name is SchoolModule {
  return (SCHOOL_MODULES as readonly string[]).includes(name);
}
