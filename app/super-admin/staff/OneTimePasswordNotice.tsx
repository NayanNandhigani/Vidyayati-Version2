// Shown to the Super Admin right after a platform staff login is created or
// its password is reset: the one-time random password, which is not stored
// anywhere in plain text and can't be shown again.
export default function OneTimePasswordNotice({ name, username, password, reset }: { name?: string; username: string; password: string; reset?: boolean }) {
  return (
    <div role="status" style={{ background: "var(--good-tint)", border: "1px solid var(--good)", borderRadius: 8, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
      <div style={{ fontWeight: 700, color: "var(--good)" }}>
        {reset ? "Password reset" : "Login created"}
        {name ? ` for ${name}` : ""}. Share these details
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
        <span>
          Username <strong className="mono">{username}</strong>
        </span>
        <span>
          Password <strong className="mono" style={{ userSelect: "all" }}>{password}</strong>
        </span>
      </div>
      <div style={{ color: "var(--muted)" }}>
        Copy it now: this password is shown only once. They&apos;ll be asked to choose their own password the first time they sign in. If it&apos;s lost, reset it to get a new one.
      </div>
    </div>
  );
}
