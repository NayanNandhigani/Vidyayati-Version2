"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { findActive, itemHref, itemLabel, menuFor } from "./sidebar-config";
import { IconSchool, IconLogOut, IconLock, IconMenu } from "./icons";

export type ShellSchool = { name: string; subtitle: string; logoUrl: string | null; initials: string };

type Props = {
  role: "SCHOOL_ADMIN" | "STAFF" | "PARENT";
  roleLabel: string;
  visibleModules: Set<string> | null; // null = no per-staff module gating (Admin sees everything)
  disabledSchoolModules: Set<string>; // school-wide off switch — hides the item for every role, Admin included
  school: ShellSchool;
  userName: string;
  onSignOut: () => void;
  children: React.ReactNode;
};

const initialsOf = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

// The school portal frame for School Admins, staff and parents: a header
// with the school's own logo and name (the school's portal, not Vidya
// Yati's), the signed-in person on the right, the menu on the left with
// "Powered by Vidya Yati" at its foot, and the page below. The Super
// Admin portal has its own layout and is unchanged.
export default function AppShell({ role, roleLabel, visibleModules, disabledSchoolModules, school, userName, onSignOut, children }: Props) {
  const pathname = usePathname();
  const panel = useSearchParams().get("panel");
  const menu = menuFor(role, disabledSchoolModules, visibleModules);
  const active = findActive(menu, pathname, panel);
  // Pages that share one menu item (e.g. Students and Certificates) are tabs above the page.
  const tabs = active?.page && active.item.pages.length > 1 ? active.item.pages : [];
  // Small screens: the menu opens over the whole page (see .app-sidebar in
  // globals.css). It closes whenever the page changes.
  const [open, setOpen] = useState(false);
  // If the logo file can't be loaded (e.g. missing from storage), show the initials instead of a broken image.
  const [logoFailed, setLogoFailed] = useState(false);
  const logoRef = useRef<HTMLImageElement>(null);
  // An image that failed before React attached onError (during page load) is caught here.
  useEffect(() => {
    const img = logoRef.current;
    if (img && img.complete && img.naturalWidth === 0) setLogoFailed(true);
  }, []);
  useEffect(() => setOpen(false), [pathname, panel]);

  return (
    <div className="app-shell">
      <header className="app-header print-hide">
        <button type="button" className="app-menu-btn" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <IconMenu style={{ width: 24, height: 24 }} />
        </button>
        <div className="app-school-logo">
          {school.logoUrl && !logoFailed ? (
            // eslint-disable-next-line @next/next/no-img-element -- a school's uploaded logo, served by app/api/school-logo
            <img ref={logoRef} src={school.logoUrl} alt={`${school.name} logo`} onError={() => setLogoFailed(true)} />
          ) : (
            <span className="app-school-initials" aria-hidden="true">
              {school.initials}
            </span>
          )}
        </div>
        <div className="app-school-text">
          <div className="app-school-name" title={school.name}>
            {school.name}
          </div>
          {school.subtitle && <div className="app-school-sub">{school.subtitle}</div>}
        </div>

        <div className="app-user">
          <div className="app-user-text">
            <div className="app-user-name">{userName}</div>
            <div className="app-user-role">{roleLabel}</div>
          </div>
          <div className="app-user-avatar" aria-hidden="true">
            {initialsOf(userName)}
          </div>
          <div className="app-user-actions">
            <Link href="/app/change-password" title="Change password" aria-label="Change password">
              <IconLock style={{ width: 16, height: 16 }} />
            </Link>
            <button type="button" onClick={onSignOut} title="Sign out" aria-label="Sign out">
              <IconLogOut style={{ width: 16, height: 16 }} />
            </button>
          </div>
        </div>
      </header>

      <div className="app-body">
        <aside className={`print-hide app-sidebar${open ? " is-open" : ""}`}>
          <nav aria-label="Menu" className="app-nav">
            {menu.map((group) => (
              <div key={group.label}>
                {group.label && <div className="navgroup">{group.label}</div>}
                {group.items.map((item) => {
                  const current = active?.item.label === item.label;
                  const Icon = item.icon;
                  return (
                    // Tapping the item already open also closes the phone menu.
                    <Link key={item.label} href={itemHref(item)} onClick={() => setOpen(false)} aria-current={current ? "page" : undefined} className={`navitem${current ? " active" : ""}`}>
                      <Icon className="icon" />
                      {itemLabel(item, role)}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* On phones the header only has room for the avatar, so the account links live in the menu. */}
          <div className="app-sidebar-account">
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>{userName}</div>
            <div style={{ fontSize: 10.5, color: "#7f8bb0", marginBottom: 8 }}>{roleLabel}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", fontSize: 12.5, whiteSpace: "nowrap" }}>
              <Link href="/app/change-password" style={{ color: "#aeb8d6", display: "flex", alignItems: "center", gap: 6, textDecoration: "none" }}>
                <IconLock style={{ width: 14, height: 14 }} /> Change password
              </Link>
              <button type="button" onClick={onSignOut} style={{ background: "none", border: "none", color: "#aeb8d6", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, padding: 0, fontSize: 12.5 }}>
                <IconLogOut style={{ width: 14, height: 14 }} /> Sign out
              </button>
            </div>
          </div>

          <div className="app-powered">
            <IconSchool style={{ width: 16, height: 16, color: "var(--marigold)" }} />
            <span>Powered by</span>
            <span className="disp app-powered-name">Vidya Yati</span>
          </div>
        </aside>

        <main className={`app-main${tabs.length ? " has-tabs" : ""}`}>
          {tabs.length > 0 && (
            <nav className="app-tabs print-hide" aria-label={active!.item.label}>
              {tabs.map((t) => (
                <Link key={t.href} href={t.href} aria-current={t.href === active!.page!.href ? "page" : undefined}>
                  {t.label}
                </Link>
              ))}
            </nav>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
