"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AccessLevel } from "@prisma/client";
import { SCHOOL_MODULES } from "@/lib/school-modules";
import { isClassScoped, presetSummary, type AccessPresetData } from "@/lib/access-presets";
import { friendlyError } from "@/lib/friendly-error";
import { deleteAccessPreset, saveAccessPreset } from "./actions";
import styles from "@/components/access.module.css";

type Preset = AccessPresetData & { heldBy: number };
type Levels = Record<string, AccessLevel>;

const CHOICES: { level: AccessLevel; label: string }[] = [
  { level: "NONE", label: "None" },
  { level: "VIEW", label: "View" },
  { level: "EDIT", label: "Edit" },
];
const levelsOf = (p?: Preset): Levels => Object.fromEntries((p?.modules ?? []).map((m) => [m.moduleName, m.accessLevel]));

export default function AccessPresetsEditor({ presets }: { presets: Preset[] }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(presets[0]?.id ?? null);
  const selected = presets.find((p) => p.id === selectedId);
  const [name, setName] = useState(selected?.name ?? "");
  const [levels, setLevels] = useState<Levels>(levelsOf(selected));
  const [message, setMessage] = useState<{ error?: boolean; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, startTransition] = useTransition();

  function open(p?: Preset) {
    setSelectedId(p?.id ?? null);
    setName(p?.name ?? "");
    setLevels(levelsOf(p));
    setMessage(null);
    setConfirmDelete(false);
  }

  function run(action: () => Promise<void>) {
    setMessage(null);
    startTransition(async () => {
      try {
        await action();
        router.refresh();
      } catch (e) {
        setMessage({ error: true, text: friendlyError(e) });
      }
    });
  }

  const save = () =>
    run(async () => {
      const result = await saveAccessPreset(selectedId, name, Object.entries(levels).map(([moduleName, accessLevel]) => ({ moduleName, accessLevel })));
      if (result.ok !== true) return setMessage({ error: true, text: result.error });
      setSelectedId(result.presetId);
      setMessage({ text: "Saved." });
    });

  const remove = () =>
    run(async () => {
      const result = await deleteAccessPreset(selectedId!);
      if (result.ok !== true) return setMessage({ error: true, text: result.error });
      open(presets.find((p) => p.id !== selectedId));
    });

  return (
    <>
      <div className={styles.head}>
        <div>
          <div className="disp" style={{ fontSize: 22 }}>Access presets</div>
          <div className={styles.hint}>One list for all schools. Give presets to employees from Schools → a school → Access management.</div>
        </div>
        <button type="button" className={styles.primary} onClick={() => open()} disabled={pending}>+ New preset</button>
      </div>

      <div className={styles.columns}>
        <div className={`card ${styles.list}`}>
          {presets.length === 0 && <p className={styles.empty}>No presets yet. Create the first one.</p>}
          {presets.map((p) => (
            <button key={p.id} type="button" aria-pressed={p.id === selectedId} className={styles.item} onClick={() => open(p)} disabled={pending}>
              <strong>{p.name}</strong>
              <span>{presetSummary(p.modules)}</span>
            </button>
          ))}
        </div>

        <div className={`card ${styles.panel}`} style={{ flexGrow: 3 }}>
          <label className="field" style={{ maxWidth: 380 }}>
            Preset name
            <input className="in" value={name} maxLength={60} placeholder="e.g. Class Teacher" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className={styles.hint}>&quot;By class&quot; modules show only the classes you pick for each employee. Reports shows whole-school figures.</div>
          <div className={styles.modules}>
            {SCHOOL_MODULES.map((m) => (
              <div key={m} className={styles.module} role="group" aria-label={m}>
                <span>
                  <strong>{m}</strong> {isClassScoped(m) && <em>by class</em>}
                </span>
                <span className={styles.levels}>
                  {CHOICES.map((c) => (
                    <button key={c.level} type="button" data-level={c.level} aria-pressed={(levels[m] ?? "NONE") === c.level} onClick={() => setLevels((prev) => ({ ...prev, [m]: c.level }))}>
                      {c.label}
                    </button>
                  ))}
                </span>
              </div>
            ))}
          </div>
          <div className={styles.foot}>
            <span className={styles.hint}>
              {selected && selected.heldBy > 0 ? `Saving also changes the access of the ${selected.heldBy} employee${selected.heldBy === 1 ? "" : "s"} who already ${selected.heldBy === 1 ? "has" : "have"} this preset.` : "No employee has this preset yet."}
            </span>
            <span className={styles.buttons}>
              {selected && (confirmDelete ? (
                <button type="button" className={styles.danger} onClick={remove} disabled={pending}>Yes, delete it</button>
              ) : (
                <button type="button" className={styles.secondary} onClick={() => setConfirmDelete(true)} disabled={pending}>Delete</button>
              ))}
              <button type="button" className={styles.primary} onClick={save} disabled={pending}>{pending ? "Saving…" : "Save preset"}</button>
            </span>
          </div>
          {message && <p role="status" className={message.error ? styles.error : styles.ok}>{message.text}</p>}
        </div>
      </div>
    </>
  );
}
