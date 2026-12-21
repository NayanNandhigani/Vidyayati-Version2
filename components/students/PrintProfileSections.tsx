import { PROFILE_SECTIONS, type ProfileValues } from "@/lib/student-profile";
import { formatIST } from "@/lib/ist";

// The printable admission application form's sections, in the same order
// as the on-screen form. Used by both the filled copy and the blank copy,
// so the two always match; only the values differ.

const GENDER: Record<string, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };

export function PrintField({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <div style={{ fontSize: 9.5, textTransform: "uppercase", letterSpacing: "0.05em", color: "#666" }}>{label}</div>
      <div style={{ fontSize: 12.5, borderBottom: "1px solid #ccc", minHeight: 18, paddingBottom: 2, overflowWrap: "anywhere" }}>{value || "\u00a0"}</div>
    </div>
  );
}

export function PrintSectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", color: "#333", background: "#f0f0f0", padding: "5px 10px", marginTop: 18, marginBottom: 10 }}>
      {children}
    </div>
  );
}

export const printGrid: React.CSSProperties = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 };

export default function PrintProfileSections({ value, classApplied }: { value: ProfileValues | null; classApplied?: string | null }) {
  const show = (key: keyof ProfileValues, kind: string) => {
    const v = value?.[key] ?? "";
    if (!v) return "";
    if (kind === "gender") return GENDER[v] ?? v;
    if (kind === "date") return formatIST(v, { day: "2-digit", month: "long", year: "numeric" });
    return v;
  };
  return (
    <>
      {PROFILE_SECTIONS.map((s, i) => (
        <div key={s.id}>
          <PrintSectionHeading>
            {i + 1}. {s.title}
          </PrintSectionHeading>
          {s.groups.map((g) => (
            <div key={g.title ?? s.id} style={{ marginBottom: g.title ? 12 : 0 }}>
              {g.title && <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 8 }}>{g.title}</div>}
              <div className="m-1col" style={printGrid}>
                {g.fields.map((fd) => (
                  <PrintField key={fd.key} label={fd.optionalNote ? `${fd.label} ${fd.optionalNote}` : fd.label} value={show(fd.key, fd.kind)} />
                ))}
                {s.id === "student" && <PrintField label="Class applying for" value={classApplied} />}
              </div>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
