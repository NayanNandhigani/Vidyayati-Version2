// Shown to the admin right after a login is created or reset: the details to
// hand over. The temporary password is random per account and only shown
// this once. The person must choose their own the first time they sign in.
export default function InitialLoginNotice({ name, username, password, reset }: { name?: string | null; username: string; password: string; reset?: boolean }) {
  return (
    <div role="status" style={{ background: "var(--good-tint)", border: "1px solid var(--good)", borderRadius: 8, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
      <div style={{ fontWeight: 700, color: "var(--good)" }}>
        {reset ? "Password reset" : "Login created"}
        {name ? ` for ${name}` : ""} — share these details
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
        <span>
          Username <strong className="mono">{username}</strong>
        </span>
        <span>
          Password <strong className="mono">{password}</strong>
        </span>
      </div>
      <div style={{ color: "var(--muted)" }}>Note the password down now. For security it won&apos;t be shown again. They&apos;ll be asked to choose their own password the first time they sign in.</div>
    </div>
  );
}
