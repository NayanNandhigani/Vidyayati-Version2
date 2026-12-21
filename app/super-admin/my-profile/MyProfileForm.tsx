"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatINR } from "@/lib/format";
import { EMPLOYMENT_TYPES, GENDERS, ID_PROOF_TYPES, INDIAN_STATES, PROFILE_STATUS_LABEL, RELATIONSHIPS, STAFF_DOCUMENTS } from "@/lib/platform-staff-profile";
import { deleteMyDocument, saveMyProfile, type MyProfileState } from "./actions";
import s from "./profile.module.css";

export type MyProfileDocument = { id: string; docType: string; originalName: string; sizeBytes: number; status: string };

export type MyProfileData = {
  name: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: string;
  currentAddress: string;
  currentCity: string;
  currentState: string;
  currentPin: string;
  permanentAddress: string;
  permanentCity: string;
  permanentState: string;
  permanentPin: string;
  panNumber: string;
  idProofType: string;
  idProofNumber: string;
  bankAccountName: string;
  bankAccountNumber: string;
  bankIfsc: string;
  emergencyName: string;
  emergencyRelation: string;
  emergencyPhone: string;
  uanNumber: string;
  employeeCode: string;
  dateJoined: string;
  title: string;
  department: string;
  employmentType: string;
  monthlySalary: number | null;
  profileStatus: string;
  reviewNote: string;
  documents: MyProfileDocument[];
};

const SECTIONS = [
  { id: "personal", label: "Personal details" },
  { id: "address", label: "Address" },
  { id: "identification", label: "Identification" },
  { id: "employment", label: "Employment" },
  { id: "payroll", label: "Payroll" },
  { id: "emergency", label: "Emergency contact" },
  { id: "documents", label: "Documents" },
] as const;

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  NOT_STARTED: { bg: "var(--line)", fg: "var(--faint)" },
  DRAFT: { bg: "var(--info-tint)", fg: "var(--info)" },
  SUBMITTED: { bg: "var(--warn-tint)", fg: "var(--warn)" },
  CHANGES_REQUESTED: { bg: "var(--critical-tint)", fg: "var(--critical)" },
  VERIFIED: { bg: "var(--good-tint)", fg: "var(--good)" },
};

function sectionDone(d: MyProfileData, id: string): boolean {
  switch (id) {
    case "personal":
      return !!(d.name && d.dateOfBirth && d.gender && d.phone);
    case "address":
      return !!(d.currentAddress && d.currentPin && d.permanentAddress && d.permanentPin);
    case "identification":
      return !!(d.panNumber && d.idProofType && d.idProofNumber);
    case "employment":
      return true; // filled by Super Admin
    case "payroll":
      return !!(d.bankAccountName && d.bankAccountNumber && d.bankIfsc);
    case "emergency":
      return !!(d.emergencyName && d.emergencyRelation && d.emergencyPhone);
    case "documents":
      return STAFF_DOCUMENTS.filter((x) => x.required).every((x) => d.documents.some((doc) => doc.docType === x.type));
    default:
      return false;
  }
}

export default function MyProfileForm({ data }: { data: MyProfileData }) {
  // Submitted by hand rather than <form action>, so React never clears the
  // form (after an error, or when an upload refreshes the page) and the
  // employee never loses what they typed.
  const [state, setState] = useState<MyProfileState>({});
  const [pending, startSave] = useTransition();
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fd = new FormData(e.currentTarget);
    fd.set("intent", submitter?.value === "submit" ? "submit" : "draft");
    startSave(async () => setState(await saveMyProfile({}, fd)));
  }
  const fe = state.fieldErrors ?? {};
  const [same, setSame] = useState(
    !!data.currentAddress && data.currentAddress === data.permanentAddress && data.currentPin === data.permanentPin && data.currentCity === data.permanentCity && data.currentState === data.permanentState
  );
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.error || state.saved) topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [state]);

  const done = SECTIONS.filter((x) => sectionDone(data, x.id)).length;
  const tone = STATUS_TONE[data.profileStatus] ?? STATUS_TONE.NOT_STARTED;

  return (
    <div className={s.page} ref={topRef}>
      <nav className={s.sideNav} aria-label="Profile sections">
        <div className={s.sideTitle}>Your profile</div>
        {SECTIONS.map((x, i) => (
          <a key={x.id} href={`#${x.id}`} className={s.sideLink}>
            <span className={sectionDone(data, x.id) ? s.dotDone : s.dot} aria-hidden="true" />
            {i + 1}. {x.label}
          </a>
        ))}
        <div className={s.progressLabel}>
          {done} of {SECTIONS.length} sections complete
        </div>
        <div className={s.progressTrack}>
          <div className={s.progressBar} style={{ width: `${Math.round((done / SECTIONS.length) * 100)}%` }} />
        </div>
      </nav>

      <div className={s.main}>
        <div className={s.headRow}>
          <h1 className="disp" style={{ margin: 0, fontSize: 24 }}>
            Complete your employee profile
          </h1>
          <span className="pill" style={{ background: tone.bg, color: tone.fg }}>
            {PROFILE_STATUS_LABEL[data.profileStatus] ?? data.profileStatus}
          </span>
        </div>
        <p className={s.note} style={{ fontSize: 13.5, margin: 0 }}>
          Vidya Yati needs these details for your employee record and payroll. Fields marked <span className={s.req}>*</span> are needed to submit. You can save a draft and come back later.
        </p>

        {data.profileStatus === "CHANGES_REQUESTED" && data.reviewNote && (
          <div className={s.alertWarn}>
            <strong>Super Admin asked for changes:</strong> {data.reviewNote}
          </div>
        )}
        {state.error && (
          <div className={s.alertError} role="alert">
            {state.error}
          </div>
        )}
        {state.saved && (
          <div className={s.alertGood} role="status">
            {state.saved === "submitted" ? "Profile submitted. Super Admin will review it." : "Draft saved."}
          </div>
        )}

        <form onSubmit={onSubmit} className={s.form}>
          <Section id="personal" n={1} title="Personal details">
            <div className={s.grid2}>
              <Field label="Full name" required error={fe.name}>
                <input className="in" name="name" defaultValue={data.name} required minLength={2} maxLength={100} autoComplete="name" />
              </Field>
              <Field label="Date of birth" required error={fe.dateOfBirth}>
                <input className="in" type="date" name="dateOfBirth" defaultValue={data.dateOfBirth} required />
              </Field>
              <Field label="Gender" required error={fe.gender}>
                <select className="in" name="gender" defaultValue={data.gender} required>
                  <option value="">Choose…</option>
                  {GENDERS.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </Field>
              <Field label="Mobile number" required error={fe.phone}>
                <input className="in mono" type="tel" name="phone" defaultValue={data.phone} required inputMode="tel" placeholder="98XXXXXXXX" maxLength={16} autoComplete="tel" />
              </Field>
              <Field label="Email" hint="Set by Super Admin when your account was made. Ask them to change it.">
                <input className="in" value={data.email} readOnly disabled />
              </Field>
            </div>
          </Section>

          <Section id="address" n={2} title="Address">
            <Field label="Current address" required error={fe.currentAddress}>
              <textarea className="in" name="currentAddress" defaultValue={data.currentAddress} required minLength={10} maxLength={300} rows={2} placeholder="House number, street, area" />
            </Field>
            <div className={s.grid3}>
              <Field label="City" error={fe.currentCity}>
                <input className="in" name="currentCity" defaultValue={data.currentCity} maxLength={60} />
              </Field>
              <Field label="State" error={fe.currentState}>
                <StateSelect name="currentState" defaultValue={data.currentState} />
              </Field>
              <Field label="PIN code" required error={fe.currentPin}>
                <input className="in mono" name="currentPin" defaultValue={data.currentPin} required inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} title="6 digits, not starting with 0" />
              </Field>
            </div>
            <label className={s.check}>
              <input type="checkbox" name="sameAsCurrent" checked={same} onChange={(e) => setSame(e.target.checked)} /> Permanent address is the same as current address
            </label>
            {!same && (
              <>
                <Field label="Permanent address" required error={fe.permanentAddress}>
                  <textarea className="in" name="permanentAddress" defaultValue={data.permanentAddress} required minLength={10} maxLength={300} rows={2} />
                </Field>
                <div className={s.grid3}>
                  <Field label="City" error={fe.permanentCity}>
                    <input className="in" name="permanentCity" defaultValue={data.permanentCity} maxLength={60} />
                  </Field>
                  <Field label="State" error={fe.permanentState}>
                    <StateSelect name="permanentState" defaultValue={data.permanentState} />
                  </Field>
                  <Field label="PIN code" required error={fe.permanentPin}>
                    <input className="in mono" name="permanentPin" defaultValue={data.permanentPin} required inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} title="6 digits, not starting with 0" />
                  </Field>
                </div>
              </>
            )}
          </Section>

          <Section id="identification" n={3} title="Identification">
            <div className={s.grid2}>
              <Field label="PAN number" required error={fe.panNumber}>
                <input className="in mono" name="panNumber" defaultValue={data.panNumber} required maxLength={10} pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" title="Like ABCDE1234F" placeholder="ABCDE1234F" style={{ textTransform: "uppercase" }} />
              </Field>
              <Field label="Identity proof type" required error={fe.idProofType}>
                <select className="in" name="idProofType" defaultValue={data.idProofType} required>
                  <option value="">Choose…</option>
                  {ID_PROOF_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="Identity proof number" required error={fe.idProofNumber} hint="For Aadhaar we keep only the last 4 digits.">
                <input className="in mono" name="idProofNumber" defaultValue={data.idProofNumber} required maxLength={20} style={{ textTransform: "uppercase" }} />
              </Field>
            </div>
            <div className={s.note}>Upload your PAN card and identity proof in section 7.</div>
          </Section>

          <Section id="employment" n={4} title="Employment" badge="Filled by Super Admin">
            <div className={s.grid3}>
              <ReadOnly label="Employee ID" value={data.employeeCode} mono />
              <ReadOnly label="Joining date" value={data.dateJoined ? new Date(data.dateJoined + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : ""} />
              <ReadOnly label="Employment type" value={(EMPLOYMENT_TYPES as readonly string[]).includes(data.employmentType) ? data.employmentType : ""} />
              <ReadOnly label="Designation" value={data.title} />
              <ReadOnly label="Department" value={data.department} />
            </div>
            <div className={s.note}>You can see these but can&apos;t change them.</div>
          </Section>

          <Section id="payroll" n={5} title="Payroll">
            <div className={s.grid2}>
              <Field label="Name on bank account" required error={fe.bankAccountName}>
                <input className="in" name="bankAccountName" defaultValue={data.bankAccountName} required maxLength={100} />
              </Field>
              <Field label="IFSC code" required error={fe.bankIfsc}>
                <input className="in mono" name="bankIfsc" defaultValue={data.bankIfsc} required maxLength={11} pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" title="Like HDFC0001234" placeholder="HDFC0001234" style={{ textTransform: "uppercase" }} />
              </Field>
              <Field label="Account number" required error={fe.bankAccountNumber} hint={data.bankAccountNumber ? "Saved number shown masked. Leave it to keep it." : undefined}>
                <input className="in mono" name="bankAccountNumber" defaultValue={data.bankAccountNumber} required maxLength={18} inputMode="numeric" autoComplete="off" />
              </Field>
              <Field label="Confirm account number" required={!data.bankAccountNumber} error={fe.bankAccountNumberConfirm}>
                <input className="in mono" name="bankAccountNumberConfirm" defaultValue={data.bankAccountNumber} maxLength={18} inputMode="numeric" autoComplete="off" onPaste={(e) => e.preventDefault()} />
              </Field>
              <ReadOnly label="Salary (monthly)" value={data.monthlySalary != null ? formatINR(data.monthlySalary) : "Set by Super Admin"} />
            </div>
          </Section>

          <Section id="emergency" n={6} title="Emergency contact">
            <div className={s.grid3}>
              <Field label="Contact name" required error={fe.emergencyName}>
                <input className="in" name="emergencyName" defaultValue={data.emergencyName} required maxLength={100} />
              </Field>
              <Field label="Relationship" required error={fe.emergencyRelation}>
                <select className="in" name="emergencyRelation" defaultValue={data.emergencyRelation} required>
                  <option value="">Choose…</option>
                  {RELATIONSHIPS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </Field>
              <Field label="Mobile number" required error={fe.emergencyPhone}>
                <input className="in mono" type="tel" name="emergencyPhone" defaultValue={data.emergencyPhone} required inputMode="tel" maxLength={16} />
              </Field>
            </div>
          </Section>

          <Section id="documents" n={7} title="Documents">
            <div className={s.note}>PDF, JPG or PNG, up to 4 MB each. A new file replaces the old one.</div>
            {fe.documents && (
              <div className={s.fieldError} role="alert">
                {fe.documents}
              </div>
            )}
            <Documents documents={data.documents} uan={data.uanNumber} uanError={fe.uanNumber} />
          </Section>

          <div className={s.actions}>
            <button type="submit" name="intent" value="submit" disabled={pending} className={s.primary}>
              {pending ? "Saving…" : "Submit for review"}
            </button>
            <button type="submit" name="intent" value="draft" formNoValidate disabled={pending} className={s.secondary}>
              Save draft
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Section({ id, n, title, badge, children }: { id: string; n: number; title: string; badge?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={s.card}>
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
    <label className="field" style={{ minWidth: 0 }}>
      <span>
        {label} {required && <span className={s.req}>*</span>}
      </span>
      {children}
      {error ? <span className={s.fieldError}>{error}</span> : hint ? <span className={s.hint}>{hint}</span> : null}
    </label>
  );
}

function ReadOnly({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="field" style={{ minWidth: 0 }}>
      <span>{label}</span>
      <div className={`in ${mono ? "mono" : ""}`} style={{ background: "var(--paper)", color: value ? "var(--ink)" : "var(--faint)" }}>
        {value || "Not set yet"}
      </div>
    </div>
  );
}

function StateSelect({ name, defaultValue }: { name: string; defaultValue: string }) {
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

function Documents({ documents, uan, uanError }: { documents: MyProfileDocument[]; uan: string; uanError?: string }) {
  return (
    <div>
      {STAFF_DOCUMENTS.map((def, i) => {
        const files = documents.filter((d) => d.docType === def.type);
        const tag = def.required && def.requirement === "Required for payroll" ? "Required" : def.requirement;
        const tone = REQ_TONE[tag] ?? REQ_TONE.Optional;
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
                  <input className="in mono" name="uanNumber" defaultValue={uan} inputMode="numeric" maxLength={12} pattern="[0-9]{12}" title="12 digits" placeholder="12 digits" />
                  {uanError && <span className={s.fieldError}>{uanError}</span>}
                </label>
              )}
              {files.map((f) => (
                <FileLine key={f.id} file={f} />
              ))}
            </div>
            <span className="pill" style={{ background: tone.bg, color: tone.fg }}>
              {tag}
            </span>
            <UploadButton docType={def.type} label={files.length && !def.multiple ? "Replace" : files.length ? "Add another" : "Upload"} disabled={!def.multiple && files.some((f) => f.status === "VERIFIED")} />
          </div>
        );
      })}
    </div>
  );
}

function FileLine({ file }: { file: MyProfileDocument }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  return (
    <div className={s.fileLine}>
      <a href={`/api/platform-staff-documents/${file.id}`} target="_blank" rel="noreferrer" className={s.fileLink}>
        {file.originalName}
      </a>
      <span className={s.note}>{formatSize(file.sizeBytes)}</span>
      <span className="pill" style={file.status === "VERIFIED" ? { background: "var(--good-tint)", color: "var(--good)" } : { background: "var(--warn-tint)", color: "var(--warn)" }}>
        {file.status === "VERIFIED" ? "Verified" : "To review"}
      </span>
      {file.status !== "VERIFIED" && (
        <button
          type="button"
          className={s.linkBtn}
          disabled={pending}
          onClick={() => {
            if (!confirm(`Remove ${file.originalName}?`)) return;
            start(async () => {
              const res = await deleteMyDocument(file.id);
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

function UploadButton({ docType, label, disabled }: { docType: string; label: string; disabled?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function onChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    if (file.size > 4 * 1024 * 1024) return setError("File is too large. The limit is 4 MB.");
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return setError("Upload a PDF, JPG or PNG file.");
    setBusy(true);
    try {
      const body = new FormData();
      body.set("docType", docType);
      body.set("file", file);
      const res = await fetch("/api/platform-staff-documents", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) setError(json.error ?? "Upload failed. Please try again.");
      else router.refresh();
    } catch {
      setError("Upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={s.uploadWrap}>
      <input ref={inputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" hidden onChange={onChange} />
      <button type="button" className={s.secondary} disabled={busy || disabled} onClick={() => inputRef.current?.click()} title={disabled ? "Verified by Super Admin" : undefined}>
        {busy ? "Uploading…" : label}
      </button>
      {error && <span className={s.fieldError}>{error}</span>}
    </div>
  );
}
