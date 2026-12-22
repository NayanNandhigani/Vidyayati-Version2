"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SCHOOL_MODULES } from "@/lib/school-modules";
import { effectivePermissions, isClassScoped, presetNeedsClasses, presetSummary, type AccessPresetData, type GrantInput } from "@/lib/access-presets";
import { friendlyError } from "@/lib/friendly-error";
import { saveStaffAccess } from "../../access-presets/actions";
import styles from "@/components/access.module.css";

type Staff = { id: string; name: string; designation: string | null; teaching: boolean; grants: GrantInput[] };
type ClassOption = { id: string; label: string; current: boolean };

const same = (a: GrantInput[], b: GrantInput[]) => {
  const key = (g: GrantInput[]) => g.map((x) => `${x.presetId}:${[...x.classIds].sort().join()}`).sort().join("|");
  return key(a) === key(b);
};

/** Super Admin only: which presets each employee of this school holds, and for which classes. */
export default function StaffAccessPanel({ schoolId, staff, presets, classes }: { schoolId: string; staff: Staff[]; presets: AccessPresetData[]; classes: ClassOption[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(staff[0]?.id ?? "");
  // Unsaved ticks are kept per employee, so moving between people loses nothing.
  const [drafts, setDrafts] = useState<Record<string, GrantInput[]>>({});
  const [message, setMessage] = useState<{ error?: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const presetById = useMemo(() => new Map(presets.map((p) => [p.id, p])), [presets]);
  const grantsOf = (s: Staff) => drafts[s.id] ?? s.grants;
  const isDirty = (s: Staff) => !same(grantsOf(s), s.grants);

  const person = staff.find((s) => s.id === selectedId);
  if (!person) return <p className={styles.empty}>This school has no staff yet. The School Admin adds them under Employees.</p>;

  const grants = grantsOf(person);
  const shown = staff.filter((s) => `${s.name} ${s.designation ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));

  function change(next: GrantInput[]) {
    setMessage(null);
    setDrafts((d) => ({ ...d, [person!.id]: next }));
  }
  const setClasses = (presetId: string, classIds: string[]) => change(grants.map((g) => (g.presetId === presetId ? { ...g, classIds } : g)));

  function save() {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await saveStaffAccess(schoolId, person!.id, grants);
        if (result.ok !== true) return setMessage({ error: true, text: result.error });
        setMessage({ text: `Saved for ${person!.name}.` });
        router.refresh();
      } catch (e) {
        setMessage({ error: true, text: friendlyError(e) });
      }
    });
  }

  const rows = effectivePermissions(grants.map((g) => ({ classIds: g.classIds, modules: presetById.get(g.presetId)?.modules ?? [] })));
  const labelOf = (ids: (string | null)[]) => classes.filter((c) => ids.includes(c.id)).map((c) => c.label).join(", ");
  const result = SCHOOL_MODULES.flatMap((m) => {
    const mine = rows.filter((r) => r.moduleName === m);
    return (["EDIT", "VIEW"] as const).flatMap((level) => {
      const at = mine.filter((r) => r.accessLevel === level);
      if (at.length === 0) return [];
      const where = isClassScoped(m) ? labelOf(at.map((r) => r.classId)) : "";
      return isClassScoped(m) && !where ? [] : [{ module: m, level, where }];
    });
  });

  return (
    <div className={styles.columns}>
      <div className={styles.list} style={{ padding: 0 }}>
        <div className="field" style={{ marginBottom: 8 }}>
          <input className="in" aria-label="Search staff" placeholder="Search staff…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className={styles.scroll}>
          {shown.length === 0 && <p className={styles.empty}>No staff match.</p>}
          {shown.map((s) => {
            const names = grantsOf(s).map((g) => presetById.get(g.presetId)?.name).filter(Boolean).join(" + ");
            return (
              <button key={s.id} type="button" className={styles.item} aria-pressed={s.id === person.id} disabled={pending} onClick={() => { setSelectedId(s.id); setMessage(null); }}>
                <strong>{s.name}</strong>
                <span>{s.designation || (s.teaching ? "Teaching" : "Non-teaching")}</span>
                <span className={names ? undefined : styles.none}>{names || "No access"}{isDirty(s) ? " · not saved" : ""}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ flex: "2 1 320px", display: "flex", flexDirection: "column", gap: 8 }}>
        <strong style={{ fontSize: 15 }}>{person.name}</strong>
        {presets.length === 0 && <p className={styles.empty}>No presets yet. Create them on the Access presets page first.</p>}
        {presets.map((p) => {
          const grant = grants.find((g) => g.presetId === p.id);
          const options = classes.filter((c) => c.current || grant?.classIds.includes(c.id));
          const currentIds = options.map((c) => c.id);
          const allOn = !!grant && currentIds.every((id) => grant.classIds.includes(id));
          return (
            <div key={p.id} className={styles.grant} data-on={!!grant}>
              <label>
                <input type="checkbox" checked={!!grant} disabled={pending} onChange={() => change(grant ? grants.filter((g) => g !== grant) : [...grants, { presetId: p.id, classIds: [] }])} />
                <span><strong>{p.name}</strong> <small>{presetSummary(p.modules)}</small></span>
              </label>
              {grant && presetNeedsClasses(p.modules) && (
                <div className={styles.classes} role="group" aria-label={`Classes for ${p.name}`}>
                  <strong>Classes:</strong>
                  {options.length === 0 && <span className={styles.hint}>This school has no classes yet.</span>}
                  {options.map((c) => {
                    const on = grant.classIds.includes(c.id);
                    return (
                      <button key={c.id} type="button" aria-pressed={on} disabled={pending} onClick={() => setClasses(p.id, on ? grant.classIds.filter((x) => x !== c.id) : [...grant.classIds, c.id])}>
                        {c.label}
                      </button>
                    );
                  })}
                  {options.length > 1 && (
                    <button type="button" className={styles.all} disabled={pending} onClick={() => setClasses(p.id, allOn ? [] : currentIds)}>
                      {allOn ? "Clear" : "Select all"}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ flex: "1 1 220px", display: "flex", flexDirection: "column", gap: 10 }}>
        <strong style={{ fontSize: 15 }}>What they can open</strong>
        <div>
          {result.length === 0 && <span className={styles.hint}>Nothing except their dashboard and own profile.</span>}
          {result.map((r) => (
            <div key={r.module + r.level} className={styles.resultRow}>
              <div>{r.module}{r.where && <span>{r.where}</span>}</div>
              <b data-level={r.level}>{r.level === "EDIT" ? "View and edit" : "View only"}</b>
            </div>
          ))}
        </div>
        <button type="button" className={styles.primary} onClick={save} disabled={pending || !isDirty(person)}>{pending ? "Saving…" : "Save access"}</button>
        {message && <p role="status" className={message.error ? styles.error : styles.ok}>{message.text}</p>}
      </div>
    </div>
  );
}
