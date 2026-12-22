import Link from "next/link";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { IconChevronRight } from "@/components/icons";
import styles from "./home.module.css";

export function HomeTitle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h1 className={`disp ${styles.title}`}>{title}</h1>
      <p className={styles.sub}>{children}</p>
    </div>
  );
}

export type Todo = { icon: ComponentType<SVGProps<SVGSVGElement>>; title: string; note?: string; action: string; href: string };

/** Things waiting for this person, each with a button to the page where it is done. */
export function TodoCard({ title, items, empty }: { title: string; items: Todo[]; empty: string }) {
  return (
    <section className="card">
      <h2 className={styles.cardHead}>{title}</h2>
      {items.length === 0 && <div className={styles.empty}>{empty}</div>}
      {items.map(({ icon: Icon, ...t }) => (
        <div key={t.title + t.href} className={styles.row}>
          <div className={styles.rowMain}>
            <Icon className={styles.rowIcon} aria-hidden="true" />
            <div style={{ minWidth: 0 }}>
              <div className={styles.rowTitle}>{t.title}</div>
              {t.note && <div className={styles.note}>{t.note}</div>}
            </div>
          </div>
          <Link href={t.href} className={styles.btn} aria-label={`${t.action}: ${t.title}`}>
            {t.action}
          </Link>
        </div>
      ))}
    </section>
  );
}

export function StatLink({ label, value, note, href }: { label: string; value: ReactNode; note?: string; href: string }) {
  return (
    <Link href={href} className={`card ${styles.stat}`}>
      <div className={styles.statLabel}>{label}</div>
      <div className={styles.statValue}>{value}</div>
      {note && <div className={styles.note}>{note}</div>}
    </Link>
  );
}

export function LinkCard({ label, value, note, href }: { label?: string; value: ReactNode; note?: string; href: string }) {
  return (
    <Link href={href} className={`card ${styles.link}`}>
      <div style={{ minWidth: 0 }}>
        {label && <div className={styles.statLabel}>{label}</div>}
        <div className={styles.linkValue} style={label ? undefined : { marginTop: 0, fontSize: 16 }}>
          {value}
        </div>
        {note && <div className={styles.note}>{note}</div>}
      </div>
      <IconChevronRight aria-hidden="true" style={{ width: 20, height: 20, flex: "none", color: "var(--faint)" }} />
    </Link>
  );
}
