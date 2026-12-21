import type { ReactNode } from "react";
import { PROFILE_SECTIONS, type FieldDef, type ProfileValues } from "@/lib/student-profile";
import { formatIST } from "@/lib/ist";

// Read-only view of the sectioned student details, for the profile page.
// Aadhaar numbers are shown in full (Nayan, 2026-12-21).

const GENDER: Record<string, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };

function display(fd: FieldDef, v: string): string {
  if (!v) return "—";
  switch (fd.kind) {
    case "gender":
      return GENDER[v] ?? v;
    case "date":
      return formatIST(v, { day: "2-digit", month: "short", year: "numeric" });
    case "mobile":
      return /^\d{10}$/.test(v) ? `+91 ${v.slice(0, 5)} ${v.slice(5)}` : v;
    case "aadhaar":
      return /^\d{12}$/.test(v) ? `${v.slice(0, 4)} ${v.slice(4, 8)} ${v.slice(8)}` : v;
    default:
      return v;
  }
}

const MONO = new Set(["date", "mobile", "aadhaar", "pin", "digits"]);

export function ViewItem({ label, value, mono, wide }: { label: string; value: ReactNode; mono?: boolean; wide?: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0, gridColumn: wide ? "1 / -1" : undefined }}>
      <dt style={{ fontSize: 11.5, color: "var(--muted)" }}>{label}</dt>
      <dd className={mono ? "mono" : undefined} style={{ margin: 0, fontWeight: 600, fontSize: 13.5, overflowWrap: "anywhere", whiteSpace: "pre-line" }}>
        {value}
      </dd>
    </div>
  );
}

const grid: React.CSSProperties = { margin: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "14px 20px" };

export function ViewSection({ n, title, children }: { n?: number; title: string; children: ReactNode }) {
  return (
    <section className="card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        {n != null && (
          <span className="mono" style={{ fontSize: 11, color: "var(--marigold-deep)", fontWeight: 600 }}>
            {String(n).padStart(2, "0")}
          </span>
        )}
        <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800 }}>{title}</h3>
      </div>
      {children}
    </section>
  );
}

export function ViewGrid({ children }: { children: ReactNode }) {
  return <dl style={grid}>{children}</dl>;
}

export default function ProfileSectionsView({ value, age, className, children }: { value: ProfileValues; age: number | null; className?: string; children?: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {PROFILE_SECTIONS.map((s, i) => (
        <ViewSection key={s.id} n={i + 1} title={s.title}>
          {s.groups.length === 1 ? (
            <ViewGrid>
              {s.groups[0]!.fields.flatMap((fd) => {
                const item = <ViewItem key={fd.key} label={fd.label} value={display(fd, value[fd.key])} mono={MONO.has(fd.kind)} />;
                if (s.id === "student" && fd.key === "aadhaarNumber" && className) return [item, <ViewItem key="class" label="Class admitted to" value={className} />];
                if (fd.key === "dob") return [item, <ViewItem key="age" label="Age" value={age != null ? `${age} ${age === 1 ? "year" : "years"}` : "—"} />];
                return [item];
              })}
            </ViewGrid>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
              {s.groups.map((g) => (
                <div key={g.title} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 800 }}>{g.title}</div>
                  <ViewGrid>
                    {g.fields.map((fd) => (
                      <ViewItem key={fd.key} label={fd.label} value={display(fd, value[fd.key])} mono={MONO.has(fd.kind)} />
                    ))}
                  </ViewGrid>
                </div>
              ))}
            </div>
          )}
        </ViewSection>
      ))}
      {children}
    </div>
  );
}
