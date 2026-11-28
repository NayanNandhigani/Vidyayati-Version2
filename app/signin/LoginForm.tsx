"use client";

import { useKeepFormValues } from "@/components/form/useKeepFormValues";
import { useActionState, useEffect } from "react";
import { loginAction, type LoginState } from "./actions";

const initialState: LoginState = {};

export default function LoginForm() {
  const [state, formAction, pending] = useActionState(loginAction, initialState);
  const keep = useKeepFormValues(state);

  // Full page load (not a client-side navigation) so the portal is rendered
  // with the session cookie the sign-in just set, replacing any older one.
  useEffect(() => {
    if (state.redirectTo) window.location.replace(state.redirectTo);
  }, [state.redirectTo]);

  return (
    <form ref={keep.ref} onSubmit={keep.capture} action={formAction} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <label className="field">
        Username
        <input className="in" type="text" name="username" required autoComplete="username" placeholder="e.g. VIDYAYATI" />
      </label>

      <label className="field">
        Password
        <input className="in" type="password" name="password" required autoComplete="current-password" placeholder="••••••••" />
      </label>

      {state.error && (
        <p
          style={{
            margin: 0,
            fontSize: 13,
            fontWeight: 600,
            color: "var(--critical)",
            background: "var(--critical-tint)",
            border: "1px solid var(--critical-border)",
            borderRadius: 8,
            padding: "8px 11px",
          }}
        >
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending || !!state.redirectTo}
        style={{
          marginTop: 4,
          background: "var(--marigold)",
          color: "#fff",
          border: "none",
          borderRadius: 8,
          padding: "10px 16px",
          fontSize: 14,
          fontWeight: 700,
          cursor: pending ? "default" : "pointer",
          opacity: pending ? 0.7 : 1,
        }}
      >
        {pending || state.redirectTo ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
