import type { ComponentType, SVGProps } from "react";
import { MODULE_FLAGS } from "@/lib/module-flags";
import {
  IconHome,
  IconUsers,
  IconBriefcase,
  IconCheckSquare,
  IconEdit,
  IconBook,
  IconClock,
  IconReceipt,
  IconCalculator,
  IconClipboard,
  IconTruck,
  IconLibrary,
  IconAward,
  IconMessage,
  IconBarChart,
  IconSettings,
  IconBox,
  IconBed,
  IconMore,
} from "./icons";

export type SchoolRole = "SCHOOL_ADMIN" | "STAFF" | "PARENT";

/** One page a menu item opens. An item with several pages shows them as tabs across the top of the page. */
export type NavPage = {
  label: string;
  /** May end in "?panel=x" when the page is one panel of a larger page. */
  href: string;
  /** Module this page belongs to: hidden when the school has it switched off, or when a staff member hasn't been granted it. Omit for pages every user of the menu can open. */
  module?: string;
};

export type NavItem = {
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  pages: NavPage[];
  /** Page listing everything inside, opened instead of the first page. */
  hub?: string;
};

export type NavGroup = { label: string; items: NavItem[] };

const one = (label: string, icon: NavItem["icon"], href: string, module?: string): NavItem => ({ label, icon, pages: [{ label, href, module }] });

const HOME = one("Home", IconHome, "/app/dashboard");
const NOTICES: NavPage[] = [
  { label: "Notices", href: "/app/communication", module: "Communication" },
  { label: "Events", href: "/app/events", module: "Events" },
];
// Teaching is behind MODULE_FLAGS.teaching (lib/module-flags.ts) until it has real content.
const TEACHING = MODULE_FLAGS.teaching ? [one("Teaching", IconBook, "/app/teaching", "Teaching")] : [];

// The menu Nayan approved on 2026-12-22: a separate, short menu for each
// kind of user, daily work first and setup last. Staff share one list; each
// person sees only the modules the Super Admin granted them, so a teacher
// and a fees clerk end up with different menus.
export const NAV_MENUS: Record<SchoolRole, NavGroup[]> = {
  SCHOOL_ADMIN: [
    { label: "", items: [HOME] },
    {
      label: "Every day",
      items: [
        one("Attendance", IconCheckSquare, "/app/attendance", "Attendance"),
        {
          label: "Fees",
          icon: IconReceipt,
          pages: [
            { label: "Student fees", href: "/app/fees", module: "Fees" },
            { label: "Fee Structure", href: "/app/institute?panel=fees", module: "Fees" },
          ],
        },
        {
          label: "Students",
          icon: IconUsers,
          pages: [
            { label: "Students", href: "/app/students", module: "Students" },
            { label: "Certificates", href: "/app/certificates", module: "Certificates" },
          ],
        },
        one("Admissions", IconClipboard, "/app/admissions", "Admissions"),
        { label: "Notices and Events", icon: IconMessage, pages: NOTICES },
      ],
    },
    {
      label: "Teaching",
      items: [
        one("Homework", IconBook, "/app/homework", "Homework"),
        one("Timetable", IconClock, "/app/timetable", "Timetable"),
        one("Exams and Results", IconEdit, "/app/exams", "Exams"),
        ...TEACHING,
      ],
    },
    {
      label: "Office",
      items: [
        one("Staff", IconBriefcase, "/app/employees", "Employees"),
        one("Income and Expenses", IconCalculator, "/app/accounts", "Accounts"),
        one("Reports", IconBarChart, "/app/reports", "Reports"),
      ],
    },
    {
      label: "Add-ons",
      items: [
        one("Transport", IconTruck, "/app/transport", "Transport"),
        one("Hostel", IconBed, "/app/hostel", "Hostel"),
        one("Library", IconLibrary, "/app/library", "Library"),
        one("Inventory", IconBox, "/app/inventory", "Inventory"),
      ],
    },
    {
      label: "Setup",
      items: [
        {
          label: "School Setup",
          icon: IconSettings,
          pages: [
            { label: "Academic Management", href: "/app/institute" },
            { label: "Settings", href: "/app/settings" },
          ],
        },
      ],
    },
  ],
  STAFF: [
    {
      label: "",
      items: [
        HOME,
        one("Attendance", IconCheckSquare, "/app/attendance", "Attendance"),
        one("Homework", IconBook, "/app/homework", "Homework"),
        one("Marks", IconEdit, "/app/exams", "Exams"),
        one("Timetable", IconClock, "/app/timetable", "Timetable"),
        ...TEACHING,
        one("Students", IconUsers, "/app/students", "Students"),
        one("Admissions", IconClipboard, "/app/admissions", "Admissions"),
        one("Fees", IconReceipt, "/app/fees", "Fees"),
        one("Income and Expenses", IconCalculator, "/app/accounts", "Accounts"),
        one("Staff", IconBriefcase, "/app/employees", "Employees"),
        one("Reports", IconBarChart, "/app/reports", "Reports"),
        one("Transport", IconTruck, "/app/transport", "Transport"),
        one("Hostel", IconBed, "/app/hostel", "Hostel"),
        one("Library", IconLibrary, "/app/library", "Library"),
        one("Inventory", IconBox, "/app/inventory", "Inventory"),
        one("Certificates", IconAward, "/app/certificates", "Certificates"),
        { label: "Notices", icon: IconMessage, pages: NOTICES },
        // A staff member fills in their own staff application profile here.
        one("My profile", IconBriefcase, "/app/my-profile"),
      ],
    },
  ],
  PARENT: [
    {
      label: "",
      items: [
        HOME,
        one("Fees", IconReceipt, "/app/fees", "Fees"),
        one("Attendance and Leave", IconCheckSquare, "/app/attendance", "Attendance"),
        one("Homework", IconBook, "/app/homework", "Homework"),
        one("Results", IconEdit, "/app/exams", "Exams"),
        { label: "Notices and Events", icon: IconMessage, pages: NOTICES },
        {
          label: "More",
          icon: IconMore,
          hub: "/app/more",
          pages: [
            { label: "Timetable", href: "/app/timetable", module: "Timetable" },
            { label: "Transport", href: "/app/transport", module: "Transport" },
            { label: "Hostel", href: "/app/hostel", module: "Hostel" },
            { label: "Library", href: "/app/library", module: "Library" },
            { label: "Certificates", href: "/app/certificates", module: "Certificates" },
          ],
        },
      ],
    },
  ],
};

/** The menu one person sees. `granted` is null when access isn't limited per person (School Admins and parents). */
export function menuFor(role: SchoolRole, disabled: Set<string>, granted: Set<string> | null): NavGroup[] {
  const canOpen = (p: NavPage) => !p.module || (!disabled.has(p.module) && (granted === null || granted.has(p.module)));
  return NAV_MENUS[role]
    .map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, pages: i.pages.filter(canOpen) })).filter((i) => i.pages.length > 0) }))
    .filter((g) => g.items.length > 0);
}

/** Where clicking a menu item goes. */
export function itemHref(item: NavItem): string {
  return item.hub ?? item.pages[0]!.href;
}

/** What to call an item: its own name, or the page's when only one of several is left (e.g. "Events" at a school without Notices). */
export function itemLabel(item: NavItem, role: SchoolRole): string {
  const full = NAV_MENUS[role].flatMap((g) => g.items).find((i) => i.label === item.label);
  return !item.hub && item.pages.length === 1 && full && full.pages.length > 1 ? item.pages[0]!.label : item.label;
}

/** Finds the menu item and page for an address. A page with a "?panel=" wins over the plain page it is part of. */
export function findActive(menu: NavGroup[], pathname: string, panel: string | null): { item: NavItem; page: NavPage | null } | null {
  let best: { item: NavItem; page: NavPage | null } | null = null;
  for (const item of menu.flatMap((g) => g.items)) {
    if (item.hub === pathname) return { item, page: null };
    for (const page of item.pages) {
      const [path, query] = page.href.split("?") as [string, string?];
      if (pathname !== path && !pathname.startsWith(path + "/")) continue;
      if (query) {
        if (new URLSearchParams(query).get("panel") === panel) return { item, page };
      } else best = best ?? { item, page };
    }
  }
  return best;
}

// Names used in the activity log and the Super Admin usage reports. Kept
// apart from the menu's wording so past and new records count together.
const LOG_LABELS: [path: string, label: string][] = [
  ["/app/dashboard", "Dashboard"],
  ["/app/my-profile", "My profile"],
  ["/app/admissions", "Admissions"],
  ["/app/institute", "Academic Management"],
  ["/app/students", "Students"],
  ["/app/employees", "Employees"],
  ["/app/attendance", "Attendance"],
  ["/app/exams", "Exams"],
  ["/app/homework", "Homework"],
  ["/app/timetable", "Timetable"],
  ["/app/teaching", "Teaching"],
  ["/app/fees", "Fees"],
  ["/app/accounts", "Accounts"],
  ["/app/transport", "Transport"],
  ["/app/hostel", "Hostel"],
  ["/app/library", "Library"],
  ["/app/inventory", "Inventory"],
  ["/app/events", "Events"],
  ["/app/certificates", "Certificates"],
  ["/app/communication", "Communication"],
  ["/app/reports", "Reports"],
  ["/app/settings", "Settings"],
];

/** Maps a request path (e.g. "/app/attendance/mark") to its module name ("Attendance"), for activity logging. */
export function moduleLabelForPath(pathname: string): string | null {
  return LOG_LABELS.find(([path]) => pathname === path || pathname.startsWith(path + "/"))?.[1] ?? null;
}
