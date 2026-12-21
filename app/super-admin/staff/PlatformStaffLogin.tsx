"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatIST } from "@/lib/ist";
import { friendlyError } from "@/lib/friendly-error";
import { resetPlatformStaffPassword } from "./actions";
import OneTimePasswordNotice from "./OneTimePasswordNotice";

// "temporary": still on the random password they were given (or, for older
// accounts, the old shared default) and not yet changed. "own": they set it.
export type PlatformLoginState = { kind: "temporary" } | { kind: "own"; changedAt: string | null };

// A platform staff login as the Super Admin sees it. The password itself is
// never shown here: a random one is shown once when the login is created or
// reset, and Reset password makes a new one.
export default function PlatformStaffLogin({ userId, username, state, canReset }: { userId: string; username: string; state: PlatformLoginState; canReset: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function reset() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setError(null);
    start(async () => {
      try {
        const res = await resetPlatformStaffPassword(userId);
        if (res.error) setError(res.error);
        else if (res.password) {
          setNewPassword(res.password);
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
        Login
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
          {state.kind === "temporary" ? (
            <span className="pill" style={{ background: "var(--warn-tint)", color: "var(--warn)", fontSize: 10.5 }}>
              Temporary, not changed yet
            </span>
          ) : (
            <div style={{ fontSize: 13 }}>Set by them{state.changedAt ? ` on ${formatIST(state.changedAt, { day: "2-digit", month: "short", year: "numeric" })}` : ""}</div>
          )}
        </div>
      </div>

      {newPassword && <OneTimePasswordNotice username={username} password={newPassword} reset />}

      {canReset && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={reset}
            disabled={pending}
            style={{ background: confirming ? "var(--critical)" : "var(--card)", color: confirming ? "#fff" : "var(--ink)", border: "1px solid var(--line)", borderRadius: 7, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            {pending ? "Resetting…" : confirming ? "Confirm: make a new random password" : "Reset password"}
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
