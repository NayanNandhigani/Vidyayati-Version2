"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@/lib/format";
import {
  EMPLOYMENT_TYPES,
  ID_PROOF_TYPES,
  INDIAN_STATES,
  OTHER_FIELDS,
  PROFILE_STATUS_LABEL,
  RELATIONSHIPS,
  SCHOOL_GENDERS,
  STAFF_DOCUMENTS,
  STAFF_TYPES,
  sectionComplete,
  sectionOfField,
} from "@/lib/school-staff-profile";
import { DEPARTMENTS } from "@/lib/staff";
import {
  createStaffApplication,
  deleteStaffProfileDocument,
  saveMyStaffProfile,
  submitStaffProfile,
  updateStaffApplication,
  type StaffProfileFormState,
} from "./staff-profile-actions";
import s from "@/app/super-admin/my-profile/profile.module.css";
import w from "./staff-form.module.css";

// The school staff application form: the same seven sections, fields and
// documents as the Vidya Yati staff form, plus section 8 for the fields the
// school form already had. Nayan (2026-12-21): one form with every section
// on it, using the full screen width — sections sit side by side where they
// fit and stack on narrow screens (same layout as the student form).
//   add  — School Admin › Employees › Add staff
//   edit — School Admin › a staff member › Edit profile
//   self — a staff member's own My profile (employment and salary read-only)

export type StaffFormMode = "add" | "edit" | "self";
export type StaffFormDocument = { id: string; docType: string; originalName: string; sizeBytes: number; status: string };

export type StaffFormData = Record<string, string>;

const SECTIONS = [
  { id: "personal", label: "Personal details" },
  { id: "address", label: "Address" },
  { id: "identification", label: "Identification" },
  { id: "employment", label: "Employment" },
  { id: "payroll", label: "Payroll" },
  { id: "emergency", label: "Emergency contact" },
  { id: "documents", label: "Documents" },
  { id: "other", label: "Other details" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  NOT_STARTED: { bg: "var(--line)", fg: "var(--faint)" },
  DRAFT: { bg: "var(--info-tint)", fg: "var(--info)" },
  SUBMITTED: { bg: "var(--warn-tint)", fg: "var(--warn)" },
  CHANGES_REQUESTED: { bg: "var(--critical-tint)", fg: "var(--critical)" },
  VERIFIED: { bg: "var(--good-tint)", fg: "var(--good)" },
};

type Props = {
  mode: StaffFormMode;
  staffId?: string;
  staffName?: string;
  data: StaffFormData;
  documents: StaffFormDocument[];
  managers: { id: string; name: string }[];
  profileStatus?: string;
  reviewNote?: string;
  initialSection?: string;
};

export default function StaffApplicationForm({ mode, staffId, staffName, data, documents, managers, profileStatus = "NOT_STARTED", reviewNote, initialSection }: Props) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<StaffProfileFormState>({});
  const [notice, setNotice] = useState<{ tone: "good" | "error"; text: string; link?: string } | null>(null);
  const [pending, startSave] = useTransition();
  const [values, setValues] = useState<StaffFormData>(data);
  const [same, setSame] = useState(
    !!data.currentAddress && data.currentAddress === data.permanentAddress && data.currentPin === data.permanentPin && (data.currentCity ?? "") === (data.permanentCity ?? "") && (data.currentState ?? "") === (data.permanentState ?? "")
  );
  // Add staff: documents are chosen now and uploaded once the staff member exists.
  const [pendingDocs, setPendingDocs] = useState<Record<string, File[]>>({});
  const fe = state.fieldErrors ?? {};
  const isSelf = mode === "self";

  // Opening Edit profile at a section (e.g. ?section=documents) scrolls to it.
  useEffect(() => {
    if (initialSection) document.getElementById(`sec-${initialSection}`)?.scrollIntoView({ block: "start" });
  }, [initialSection]);

  // A failed save: bring the first field with a problem into view.
  const errorSignature = Object.keys(state.fieldErrors ?? {}).join(",");
  useEffect(() => {
    if (!errorSignature) return;
    const el = formRef.current?.querySelector<HTMLElement>('[data-invalid="true"]');
    el?.scrollIntoView({ block: "center" });
  }, [errorSignature, state.at]);

  function readValues() {
    if (!formRef.current) return;
    const fd = new FormData(formRef.current);
    const next: StaffFormData = {};
    for (const [k, v] of fd.entries()) if (typeof v === "string") next[k] = v;
    // Read-only fields aren't in the form; keep them for the progress dots.
    setValues({ ...data, ...next });
  }

  const docTypes = [...documents.map((d) => d.docType), ...Object.keys(pendingDocs).filter((k) => pendingDocs[k].length)];
  const sectionErrors = new Set(Object.keys(fe).map((k) => sectionOfField(k)));

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = submitter?.value === "submit" ? "submit" : "draft";
    const fd = new FormData(e.currentTarget);
    fd.set("intent", intent);
    if (mode === "add") fd.set("pendingDocTypes", Object.keys(pendingDocs).filter((k) => pendingDocs[k].length).join(","));
    setNotice(null);
    startSave(async () => {
      const action = mode === "add" ? createStaffApplication : mode === "edit" ? updateStaffApplication : saveMyStaffProfile;
      const res = await action({}, fd);
      setState(res);
      if (res.error) {
        setState({ ...res, at: Date.now() });
        return;
      }
      if (mode === "add" && res.staffId) {
        const failedUploads: string[] = [];
        for (const [docType, files] of Object.entries(pendingDocs)) {
          for (const file of files) {
            const err = await uploadDocument(res.staffId, docType, file);
            if (err) failedUploads.push(`${file.name}: ${err}`);
          }
        }
        if (failedUploads.length) {
          setNotice({ tone: "error", text: `Staff member added, but some files didn't upload. ${failedUploads.join(" ")} Open their profile and upload them again.`, link: `/app/employees/${res.staffId}/edit?section=documents` });
          return;
        }
        if (intent === "submit") {
          const sub = await submitStaffProfile(res.staffId);
          if (sub.error) {
            setNotice({ tone: "error", text: sub.error, link: `/app/employees/${res.staffId}/edit?section=documents` });
            return;
          }
        }
        router.push(`/app/employees/${res.staffId}`);
        return;
      }
      setNotice({
        tone: "good",
        text: res.saved === "submitted" ? (isSelf ? "Profile submitted. Your School Admin will review it." : "Profile saved and marked complete.") : "Draft saved.",
        link: mode === "edit" && staffId ? `/app/employees/${staffId}` : undefined,
      });
      router.refresh();
    });
  }

  const tone = STATUS_TONE[profileStatus] ?? STATUS_TONE.NOT_STARTED;
  const done = SECTIONS.filter((x) => x.id !== "other" && sectionComplete(values, x.id, docTypes)).length;
  const title = mode === "add" ? "Add staff" : isSelf ? "My profile" : `Edit profile${staffName ? `: ${staffName}` : ""}`;
  const submitLabel = mode === "add" ? "Add staff" : isSelf ? "Submit for review" : "Save and mark complete";

  return (
    <div className={w.wrap}>
      <div className={w.top}>
        <div style={{ fontSize: 12.5, color: "var(--faint)", width: "100%" }}>
          {isSelf ? (
            "My profile"
          ) : (
            <>
              <Link href="/app/employees" style={{ color: "var(--marigold-deep)" }}>
                Employees
              </Link>{" "}
              ›{" "}
              {mode === "edit" && staffId ? (
                <>
                  <Link href={`/app/employees/${staffId}`} style={{ color: "var(--marigold-deep)" }}>
                    {staffName}
                  </Link>{" "}
                  › Edit profile
                </>
              ) : (
                "Add staff"
              )}
            </>
          )}
        </div>
        <h1 className="disp" style={{ margin: 0, fontSize: 22 }}>
          {title}
        </h1>
        {mode !== "add" && (
          <span className="pill" style={{ background: tone.bg, color: tone.fg }}>
            {PROFILE_STATUS_LABEL[profileStatus] ?? profileStatus}
          </span>
        )}
      </div>

      {isSelf && profileStatus === "CHANGES_REQUESTED" && reviewNote && (
        <div className={s.alertWarn}>
          <strong>Your School Admin asked for changes:</strong> {reviewNote}
        </div>
      )}
      {state.error && (
        <div className={s.alertError} role="alert">
          {state.error}
          {Object.keys(fe).length > 0 && (
            <> Sections: {SECTIONS.filter((x) => sectionErrors.has(x.id)).map((x) => x.label).join(", ")}.</>
          )}
        </div>
      )}
      {notice && (
        <div className={notice.tone === "good" ? s.alertGood : s.alertError} role={notice.tone === "good" ? "status" : "alert"}>
          {notice.text}{" "}
          {notice.link && (
            <Link href={notice.link} style={{ color: "inherit" }}>
              {notice.tone === "good" ? "Back to profile" : "Open their profile"}
            </Link>
          )}
        </div>
      )}

      <form ref={formRef} onSubmit={onSubmit} onChange={readValues} noValidate className={w.form}>
          {staffId && mode === "edit" && <input type="hidden" name="staffId" value={staffId} />}
          <div className={w.grid}>
            <Section id="personal" n={1} title="Personal details">
              <div className={s.grid2}>
                <Field label="Full name" required error={fe.name}>
                  <input className="in" name="name" defaultValue={data.name} required minLength={2} maxLength={100} autoComplete="off" />
                </Field>
                <Field label="Date of birth" required error={fe.dateOfBirth}>
                  <input className="in" type="date" name="dateOfBirth" defaultValue={data.dateOfBirth} />
                </Field>
                <Field label="Gender" required error={fe.gender}>
                  <select className="in" name="gender" defaultValue={data.gender}>
                    <option value="">Choose…</option>
                    {SCHOOL_GENDERS.map((g) => (
                      <option key={g}>{g}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Mobile number" required error={fe.phone}>
                  <input className="in mono" type="tel" name="phone" defaultValue={data.phone} inputMode="tel" placeholder="98XXXXXXXX" maxLength={16} />
                </Field>
                {isSelf ? (
                  <ReadOnly label="Email" value={data.email} hint="Set by your School Admin. Ask them to change it." />
                ) : (
                  <Field label="Email" required error={fe.email}>
                    <input className="in" type="email" name="email" defaultValue={data.email} maxLength={120} placeholder="name@example.com" />
                  </Field>
                )}
              </div>
            </Section>

            <Section id="address" n={2} title="Address">
              <Field label="Current address" required error={fe.currentAddress}>
                <textarea className="in" name="currentAddress" defaultValue={data.currentAddress} minLength={10} maxLength={300} rows={2} placeholder="House number, street, area" />
              </Field>
              <div className={s.grid3}>
                <Field label="City" error={fe.currentCity}>
                  <input className="in" name="currentCity" defaultValue={data.currentCity} maxLength={60} />
                </Field>
                <Field label="State" error={fe.currentState}>
                  <StateSelect name="currentState" defaultValue={data.currentState} />
                </Field>
                <Field label="PIN code" required error={fe.currentPin}>
                  <input className="in mono" name="currentPin" defaultValue={data.currentPin} inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} title="6 digits, not starting with 0" />
                </Field>
              </div>
              <label className={s.check}>
                <input type="checkbox" name="sameAsCurrent" checked={same} onChange={(e) => setSame(e.target.checked)} /> Permanent address is the same as current address
              </label>
              {!same && (
                <>
                  <Field label="Permanent address" required error={fe.permanentAddress}>
                    <textarea className="in" name="permanentAddress" defaultValue={data.permanentAddress} minLength={10} maxLength={300} rows={2} />
                  </Field>
                  <div className={s.grid3}>
                    <Field label="City" error={fe.permanentCity}>
                      <input className="in" name="permanentCity" defaultValue={data.permanentCity} maxLength={60} />
                    </Field>
                    <Field label="State" error={fe.permanentState}>
                      <StateSelect name="permanentState" defaultValue={data.permanentState} />
                    </Field>
                    <Field label="PIN code" required error={fe.permanentPin}>
                      <input className="in mono" name="permanentPin" defaultValue={data.permanentPin} inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} title="6 digits, not starting with 0" />
                    </Field>
                  </div>
                </>
              )}
            </Section>

            <Section id="identification" n={3} title="Identification">
              <div className={s.grid2}>
                <Field label="PAN number" required error={fe.panNumber}>
                  <input className="in mono" name="panNumber" defaultValue={data.panNumber} maxLength={10} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" title="Like ABCDE1234F" placeholder="ABCDE1234F" style={{ textTransform: "uppercase" }} />
                </Field>
                <Field label="Identity proof type" required error={fe.idProofType}>
                  <select className="in" name="idProofType" defaultValue={data.idProofType}>
                    <option value="">Choose…</option>
                    {ID_PROOF_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Identity proof number" required error={fe.idProofNumber} hint="For Aadhaar only the last 4 digits are kept.">
                  <input className="in mono" name="idProofNumber" defaultValue={data.idProofNumber} maxLength={20} style={{ textTransform: "uppercase" }} />
                </Field>
              </div>
              <div className={s.note}>Seen only by the School Admin and the staff member. Upload the PAN card and identity proof in section 7.</div>
            </Section>

            <Section id="employment" n={4} title="Employment" badge="Filled by School Admin">
              {isSelf ? (
                <>
                  <div className={s.grid3}>
                    <ReadOnly label="Employee ID" value={data.employeeId} mono />
                    <ReadOnly label="Joining date" value={data.dateJoined ? new Date(data.dateJoined + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : ""} />
                    <ReadOnly label="Employment type" value={data.employmentType} />
                    <ReadOnly label="Designation" value={data.designation} />
                    <ReadOnly label="Department" value={data.department} />
                    <ReadOnly label="Staff type" value={STAFF_TYPES.find((t) => t.value === data.staffCategory)?.label ?? ""} />
                    <ReadOnly label="Login username" value={data.username} mono />
                  </div>
                  <div className={s.note}>You can see these but can&apos;t change them.</div>
                </>
              ) : (
                <>
                  <div className={s.grid3}>
                    <Field label="Employee ID" error={fe.employeeId}>
                      <input className="in mono" name="employeeId" defaultValue={data.employeeId} maxLength={20} placeholder="EMP-0001" style={{ textTransform: "uppercase" }} />
                    </Field>
                    <Field label="Joining date" error={fe.dateJoined}>
                      <input className="in" type="date" name="dateJoined" defaultValue={data.dateJoined} />
                    </Field>
                    <Field label="Employment type" error={fe.employmentType}>
                      <select className="in" name="employmentType" defaultValue={(EMPLOYMENT_TYPES as readonly string[]).includes(data.employmentType) ? data.employmentType : ""}>
                        <option value="">Choose…</option>
                        {EMPLOYMENT_TYPES.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Designation" error={fe.designation}>
                      <input className="in" name="designation" defaultValue={data.designation} maxLength={80} placeholder="Maths Teacher" />
                    </Field>
                    <Field label="Department" error={fe.department}>
                      <select className="in" name="department" defaultValue={data.department}>
                        <option value="">Choose…</option>
                        {data.department && !(DEPARTMENTS as readonly string[]).includes(data.department) && <option>{data.department}</option>}
                        {DEPARTMENTS.map((d) => (
                          <option key={d}>{d}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Staff type" required error={fe.staffCategory}>
                      <select className="in" name="staffCategory" defaultValue={data.staffCategory} required>
                        <option value="">Choose…</option>
                        {STAFF_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {mode === "add" ? (
                      <Field label="Login username" required error={fe.username} hint="Letters, digits and dots, used to sign in">
                        <input className="in mono" name="username" defaultValue={data.username} required minLength={3} maxLength={40} autoComplete="off" placeholder="priya.kapoor" style={{ textTransform: "lowercase" }} />
                      </Field>
                    ) : (
                      <ReadOnly label="Login username" value={data.username} mono hint="Change it from the staff page's login panel." />
                    )}
                  </div>
                  <div className={s.note}>Staff type decides teaching or non-teaching access. Non-teaching staff can&apos;t see student data.</div>
                </>
              )}
            </Section>

            <Section id="payroll" n={5} title="Payroll">
              <div className={s.grid2}>
                <Field label="Name on bank account" required error={fe.bankAccountName}>
                  <input className="in" name="bankAccountName" defaultValue={data.bankAccountName} maxLength={100} />
                </Field>
                <Field label="IFSC code" required error={fe.bankIfsc}>
                  <input className="in mono" name="bankIfsc" defaultValue={data.bankIfsc} maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" title="Like SBIN0001234" placeholder="SBIN0001234" style={{ textTransform: "uppercase" }} />
                </Field>
                <Field label="Account number" required error={fe.bankAccountNumber} hint={data.bankAccountNumber ? "Saved number shown masked. Leave it to keep it." : undefined}>
                  <input className="in mono" name="bankAccountNumber" defaultValue={data.bankAccountNumber} maxLength={18} inputMode="numeric" autoComplete="off" />
                </Field>
                <Field label="Confirm account number" required={!data.bankAccountNumber} error={fe.bankAccountNumberConfirm}>
                  <input className="in mono" name="bankAccountNumberConfirm" defaultValue={data.bankAccountNumber} maxLength={18} inputMode="numeric" autoComplete="off" onPaste={(e) => e.preventDefault()} />
                </Field>
                {isSelf ? (
                  <ReadOnly label="Salary (monthly)" value={data.monthlySalary ? formatINR(Number(data.monthlySalary)) : "Set by School Admin"} />
                ) : (
                  <Field label="Salary (monthly, ₹)" error={fe.monthlySalary}>
                    <input className="in mono" name="monthlySalary" defaultValue={data.monthlySalary} inputMode="decimal" maxLength={12} placeholder="38000" />
                  </Field>
                )}
              </div>
              <div className={s.note}>Seen only by the School Admin and the staff member.</div>
            </Section>

            <Section id="emergency" n={6} title="Emergency contact">
              <div className={s.grid3}>
                <Field label="Contact name" required error={fe.emergencyName}>
                  <input className="in" name="emergencyName" defaultValue={data.emergencyName} maxLength={100} />
                </Field>
                <Field label="Relationship" required error={fe.emergencyRelation}>
                  <select className="in" name="emergencyRelation" defaultValue={data.emergencyRelation}>
                    <option value="">Choose…</option>
                    {RELATIONSHIPS.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Mobile number" required error={fe.emergencyPhone}>
                  <input className="in mono" type="tel" name="emergencyPhone" defaultValue={data.emergencyPhone} inputMode="tel" maxLength={16} />
                </Field>
              </div>
            </Section>

            <Section id="documents" n={7} title="Documents">
              <div className={s.note}>PDF, JPG or PNG, up to 4 MB each. A new file replaces the old one. Seen only by the School Admin and the staff member.</div>
              {fe.documents && (
                <div className={s.fieldError} role="alert" data-invalid="true">
                  {fe.documents}
                </div>
              )}
              <div>
                {STAFF_DOCUMENTS.map((def, i) => {
                  const files = documents.filter((d) => d.docType === def.type);
                  const chosen = pendingDocs[def.type] ?? [];
                  const tag = def.required && def.requirement === "Required for payroll" ? "Required" : def.requirement;
                  const t = REQ_TONE[tag] ?? REQ_TONE.Optional;
                  return (
                    <div key={def.type} className={s.docRow} style={i === STAFF_DOCUMENTS.length - 1 ? { borderBottom: "none" } : undefined}>
                      <div className={s.docInfo}>
                        <div className={s.docName}>
                          {def.label} {def.required && <span className={s.req}>*</span>}
                        </div>
                        {def.hint && <div className={s.note}>{def.hint}</div>}
                        {def.type === "PF_UAN" && (
                          <label className="field" style={{ marginTop: 6, maxWidth: 260 }}>
                            <span>UAN number</span>
                            <input className="in mono" name="uanNumber" defaultValue={data.uanNumber} inputMode="numeric" maxLength={12} pattern="[0-9]{12}" title="12 digits" placeholder="12 digits" />
                            {fe.uanNumber && <span className={s.fieldError}>{fe.uanNumber}</span>}
                          </label>
                        )}
                        {files.map((f) => (
                          <FileLine key={f.id} file={f} canRemove={!isSelf || f.status !== "VERIFIED"} />
                        ))}
                        {chosen.map((f, j) => (
                          <div key={j} className={s.fileLine}>
                            <span className={w.pending}>{f.name}</span>
                            <span className={s.note}>{formatSize(f.size)} · uploads when you add the staff member</span>
                            <button type="button" className={s.linkBtn} onClick={() => setPendingDocs((p) => ({ ...p, [def.type]: (p[def.type] ?? []).filter((_, k) => k !== j) }))}>
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                      <span className="pill" style={{ background: t.bg, color: t.fg }}>
                        {tag}
                      </span>
                      {mode === "add" ? (
                        <ChooseButton
                          label={chosen.length && !def.multiple ? "Replace" : chosen.length ? "Add another" : "Choose file"}
                          onFile={(file) => setPendingDocs((p) => ({ ...p, [def.type]: def.multiple ? [...(p[def.type] ?? []), file] : [file] }))}
                        />
                      ) : (
                        <UploadButton
                          staffId={isSelf ? undefined : staffId}
                          docType={def.type}
                          label={files.length && !def.multiple ? "Replace" : files.length ? "Add another" : "Upload"}
                          disabled={isSelf && !def.multiple && files.some((f) => f.status === "VERIFIED")}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </Section>

            <Section id="other" n={8} title="Other details" badge="Optional">
              <div className={s.note}>More details the school keeps for staff. All optional.{isSelf ? " Some are set by your School Admin." : ""}</div>
              <div className={s.grid3}>
                {OTHER_FIELDS.map((f) => {
                  const locked = isSelf && f.admin;
                  if (locked) {
                    const shown = f.kind === "manager" ? managers.find((m) => m.id === data[f.key])?.name ?? "" : data[f.key];
                    return <ReadOnly key={f.key} label={f.label} value={shown} />;
                  }
                  return (
                    <Field key={f.key} label={f.label} error={fe[f.key]} hint={f.hint}>
                      {f.kind === "select" ? (
                        <select className="in" name={f.key} defaultValue={data[f.key]}>
                          <option value="">Choose…</option>
                          {data[f.key] && !f.options!.includes(data[f.key]) && <option>{data[f.key]}</option>}
                          {f.options!.map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      ) : f.kind === "manager" ? (
                        <select className="in" name={f.key} defaultValue={data[f.key]}>
                          <option value="">None</option>
                          {managers
                            .filter((m) => m.id !== staffId)
                            .map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                        </select>
                      ) : f.kind === "textarea" ? (
                        <textarea className="in" name={f.key} defaultValue={data[f.key]} rows={2} maxLength={300} />
                      ) : (
                        <input
                          className={`in ${f.kind === "number" || f.kind === "time" || f.private ? "mono" : ""}`}
                          name={f.key}
                          type={f.kind === "time" ? "time" : "text"}
                          inputMode={f.kind === "number" ? "numeric" : undefined}
                          defaultValue={data[f.key]}
                          maxLength={f.kind === "number" ? 2 : 120}
                        />
                      )}
                    </Field>
                  );
                })}
              </div>
            </Section>
          </div>

          <div className={w.bar}>
            <span className={w.stepCount}>
              {done} of 7 sections complete{sectionErrors.size > 0 ? ` · check: ${SECTIONS.filter((x) => sectionErrors.has(x.id)).map((x) => x.label).join(", ")}` : ""}
            </span>
            <span className={w.barGap} />
            {mode !== "self" && (
              <Link href={mode === "edit" && staffId ? `/app/employees/${staffId}` : "/app/employees"} className={s.secondary} style={{ textDecoration: "none" }}>
                Cancel
              </Link>
            )}
            <button type="submit" name="intent" value="draft" disabled={pending} className={s.secondary}>
              {pending ? "Saving…" : "Save draft"}
            </button>
            <button type="submit" name="intent" value="submit" disabled={pending} className={s.primary}>
              {pending ? "Saving…" : submitLabel}
            </button>
          </div>
      </form>
    </div>
  );
}

const WIDE = new Set<SectionId>(["documents", "other"]);

function Section({ id, n, title, badge, children }: { id: SectionId; n: number; title: string; badge?: string; children: React.ReactNode }) {
  // Wide sections take the full row; the others sit side by side when the
  // screen is wide enough and stack when it isn't.
  return (
    <section id={`sec-${id}`} className={w.card} style={WIDE.has(id) ? { gridColumn: "1 / -1" } : undefined}>
      <h2 className={s.cardHead}>
        <span className={s.num}>{n}</span>
        {title}
        {badge && <span className={s.badge}>{badge}</span>}
      </h2>
      {children}
    </section>
  );
}

function Field({ label, required, error, hint, children }: { label: string; required?: boolean; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field" style={{ minWidth: 0 }} data-invalid={error ? "true" : undefined}>
      <span>
        {label} {required && <span className={s.req}>*</span>}
      </span>
      {children}
      {error ? <span className={s.fieldError}>{error}</span> : hint ? <span className={s.hint}>{hint}</span> : null}
    </label>
  );
}

function ReadOnly({ label, value, mono, hint }: { label: string; value: string | undefined; mono?: boolean; hint?: string }) {
  return (
    <div className="field" style={{ minWidth: 0 }}>
      <span>{label}</span>
      <div className={`in ${mono ? "mono" : ""}`} style={{ background: "var(--paper)", color: value ? "var(--ink)" : "var(--faint)" }}>
        {value || "Not set yet"}
      </div>
      {hint && <span className={s.hint}>{hint}</span>}
    </div>
  );
}

function StateSelect({ name, defaultValue }: { name: string; defaultValue: string | undefined }) {
  return (
    <select className="in" name={name} defaultValue={defaultValue}>
      <option value="">Choose…</option>
      {INDIAN_STATES.map((st) => (
        <option key={st}>{st}</option>
      ))}
    </select>
  );
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const REQ_TONE: Record<string, { bg: string; fg: string }> = {
  Required: { bg: "var(--critical-tint)", fg: "var(--critical)" },
  Payroll: { bg: "var(--critical-tint)", fg: "var(--critical)" },
  Recommended: { bg: "var(--warn-tint)", fg: "var(--warn)" },
  Optional: { bg: "var(--line)", fg: "var(--faint)" },
  "If applicable": { bg: "var(--line)", fg: "var(--faint)" },
  "Role dependent": { bg: "var(--info-tint)", fg: "var(--info)" },
  "Employment record": { bg: "var(--teal-tint)", fg: "var(--teal)" },
  Verification: { bg: "var(--critical-tint)", fg: "var(--critical)" },
};

function checkFile(file: File): string | null {
  if (file.size > 4 * 1024 * 1024) return "File is too large. The limit is 4 MB.";
  if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return "Upload a PDF, JPG or PNG file.";
  return null;
}

async function uploadDocument(staffId: string | undefined, docType: string, file: File): Promise<string | null> {
  try {
    const body = new FormData();
    if (staffId) body.set("staffId", staffId);
    body.set("docType", docType);
    body.set("file", file);
    const res = await fetch("/api/staff-profile-documents", { method: "POST", body });
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    return res.ok ? null : json.error ?? "Upload failed. Please try again.";
  } catch {
    return "Upload failed. Check your connection and try again.";
  }
}

function FileLine({ file, canRemove }: { file: StaffFormDocument; canRemove: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className={s.fileLine}>
      <a href={`/api/staff-profile-documents/${file.id}`} target="_blank" rel="noreferrer" className={s.fileLink}>
        {file.originalName}
      </a>
      <span className={s.note}>{formatSize(file.sizeBytes)}</span>
      <span className="pill" style={file.status === "VERIFIED" ? { background: "var(--good-tint)", color: "var(--good)" } : { background: "var(--warn-tint)", color: "var(--warn)" }}>
        {file.status === "VERIFIED" ? "Verified" : "To review"}
      </span>
      {canRemove && (
        <button
          type="button"
          className={s.linkBtn}
          disabled={pending}
          onClick={() => {
            if (!confirm(`Remove ${file.originalName}?`)) return;
            start(async () => {
              const res = await deleteStaffProfileDocument(file.id);
              if (res.error) setError(res.error);
              else router.refresh();
            });
          }}
        >
          {pending ? "Removing…" : "Remove"}
        </button>
      )}
      {error && <span className={s.fieldError}>{error}</span>}
    </div>
  );
}

function ChooseButton({ label, onFile }: { label: string; onFile: (f: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={s.uploadWrap}>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const err = checkFile(file);
          setError(err);
          if (!err) onFile(file);
        }}
      />
      <button type="button" className={s.secondary} onClick={() => inputRef.current?.click()}>
        {label}
      </button>
      {error && <span className={s.fieldError}>{error}</span>}
    </div>
  );
}

function UploadButton({ staffId, docType, label, disabled }: { staffId?: string; docType: string; label: string; disabled?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const err = checkFile(file);
    setError(err);
    if (err) return;
    setBusy(true);
    const upErr = await uploadDocument(staffId, docType, file);
    setBusy(false);
    if (upErr) setError(upErr);
    else router.refresh();
  }

  return (
    <div className={s.uploadWrap}>
      <input ref={inputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" hidden onChange={onChange} />
      <button type="button" className={s.secondary} disabled={busy || disabled} onClick={() => inputRef.current?.click()} title={disabled ? "Verified by your School Admin" : undefined}>
        {busy ? "Uploading…" : label}
      </button>
      {error && <span className={s.fieldError}>{error}</span>}
    </div>
  );
}
