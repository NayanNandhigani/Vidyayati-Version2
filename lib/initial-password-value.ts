// How an admin sees an account's password — plain values with no server
// imports, so browser components can use them too. The hashing and database
// side lives in lib/initial-password.ts.
//
// Every new or reset account gets its own random temporary password
// (security review 2026-12, finding 2: everyone used to start on "12345").
// It is shown to the admin once, right after they create or reset the
// account, and is only ever stored hashed — so it can't be shown again.
// To hand over a new one, the admin resets the account.

/** What an admin sees about an account's password. */
export type PasswordStatus = { initial: true } | { initial: false; changedAt: string | null };

export function passwordStatus(user: { usesInitialPassword: boolean; passwordChangedAt: Date | null }): PasswordStatus {
  return user.usesInitialPassword ? { initial: true } : { initial: false, changedAt: user.passwordChangedAt?.toISOString() ?? null };
}
