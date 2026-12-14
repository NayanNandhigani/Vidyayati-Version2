"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { PasswordStatus } from "@/lib/initial-password-value";
import { dismissPasswordFlash } from "@/app/password-flash-actions";
import { formatIST } from "@/lib/ist";
import { friendlyError } from "@/lib/friendly-error";

// An account's login as its admin sees it: the username, whether the person
// is still on a temporary password or when they set their own, and a button
// to give them a new temporary password. A temporary password is random per
// account and is shown here only once — right after the account was created
// (flashPassword) or reset — because only its hash is stored.
export default function LoginCredentials({
  username,
  status,
  onReset,
  flashPassword = null,
  title = "Login",
}: {
  username: string;
  status: PasswordStatus;
  onReset?: () => Promise<{ error?: string; password?: string } | void>;
  /** A just-created account's temporary password, parked across the redirect (lib/password-flash.ts). */
  flashPassword?: string | null;
  title?: string;
}) {
  const router = useRouter();
  // Remember whose password it is, so it never shows under a different account
  // if this panel is reused for another person (e.g. the platform staff list).
  const [shown, setShown] = useState<{ username: string; password: string } | null>(flashPassword ? { username, password: flashPassword } : null);
  const shownPassword = shown && shown.username === username ? shown.password : null;
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Shown once: clear the parked copy as soon as it's on screen.
  useEffect(() => {
    if (flashPassword) dismissPasswordFlash().catch(() => {});
  }, [flashPassword]);

  function reset() {
    if (!onReset) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setError(null);
    start(async () => {
      try {
        const res = await onReset();
        if (res && res.error) setError(res.error);
        else {
          if (res && res.password) setShown({ username, password: res.password });
          router.refresh();
        }
      } catch (err) {
        setError(friendlyError(err));
      }
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="mono" style={{ fontSize: 10.5, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--faint)" }}>
        {title}
      </div>
      <div className="m-1col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Username</div>
          <div className="mono" style={{ fontSize: 13.5, fontWeight: 700 }}>
            {username}
          </div>
        </div>
        <div>
          <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Password</div>
          {shownPassword ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="mono" style={{ fontSize: 13.5, fontWeight: 700 }}>
                {shownPassword}
              </span>
              <span className="pill" style={{ background: "var(--warn-tint)", color: "var(--warn)", fontSize: 10.5 }}>
                Temporary
              </span>
            </div>
          ) : status.initial ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13 }}>Temporary password</span>
              <span className="pill" style={{ background: "var(--warn-tint)", color: "var(--warn)", fontSize: 10.5 }}>
                Not changed yet
              </span>
            </div>
          ) : (
            <div style={{ fontSize: 13 }}>
              Set by them{status.changedAt ? ` on ${formatIST(status.changedAt, { day: "2-digit", month: "short", year: "numeric" })}` : ""}
            </div>
          )}
        </div>
      </div>
      {shownPassword ? (
        <div role="status" style={{ fontSize: 11.5, color: "var(--warn)", fontWeight: 600 }}>
          Note this password down and share it now. For security it won&apos;t be shown again. They&apos;ll choose their own the first time they sign in.
        </div>
      ) : status.initial ? (
        <div style={{ fontSize: 11.5, color: "var(--muted)" }}>They haven&apos;t signed in and chosen their own password yet. If they don&apos;t have their temporary password, reset it to get a new one.</div>
      ) : null}
      {onReset && !shownPassword && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={reset}
            disabled={pending}
            style={{ background: confirming ? "var(--critical)" : "var(--card)", color: confirming ? "#fff" : "var(--ink)", border: "1px solid var(--line)", borderRadius: 7, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            {pending ? "Resetting…" : confirming ? "Confirm: give a new temporary password" : "Reset password"}
          </button>
          {confirming && (
            <span onClick={() => setConfirming(false)} style={{ fontSize: 12, color: "var(--muted)", cursor: "pointer" }}>
              Cancel
            </span>
          )}
        </div>
      )}
      {error && <div style={{ fontSize: 12, color: "var(--critical)" }}>{error}</div>}
    </div>
  );
}
