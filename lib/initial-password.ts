import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";

export { passwordStatus, type PasswordStatus } from "./initial-password-value";

// Every new portal account (School Admin, staff, parent, platform staff)
// starts on its own random temporary password. The admin who creates or
// resets the account sees it once, to hand over; the user must choose their
// own the first time they sign in (middleware + the change-password page).
// Only the bcrypt hash is stored.

// No 0/O, 1/l/I: these get read out over the phone and copied by hand.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
export const TEMP_PASSWORD_LENGTH = 8;

/** A fresh random temporary password, from a cryptographically secure source. */
export function generateTemporaryPassword(length = TEMP_PASSWORD_LENGTH): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

/**
 * Fields for a new User row on a fresh temporary password, plus the
 * password itself so the caller can show it to the admin once. Spread
 * `data` into the create; never store or log `password`.
 */
export async function initialPasswordFields() {
  const password = generateTemporaryPassword();
  return {
    password,
    data: {
      passwordHash: await bcrypt.hash(password, 10),
      usesInitialPassword: true,
      mustChangePassword: true,
      setupTokenHash: null,
      setupTokenExpiresAt: null,
      failedLoginCount: 0,
      lockedUntil: null,
    },
  };
}

/** Puts an existing account on a new temporary password (admin "Reset password"). Returns it, to show once. */
export async function resetToInitialPassword(userId: string): Promise<string> {
  const { password, data } = await initialPasswordFields();
  await db.user.update({ where: { id: userId }, data });
  return password;
}

/** Fields to store when a user sets their own password. */
export async function ownPasswordFields(newPassword: string) {
  return {
    passwordHash: await bcrypt.hash(newPassword, 10),
    usesInitialPassword: false,
    mustChangePassword: false,
    passwordChangedAt: new Date(),
    setupTokenHash: null,
    setupTokenExpiresAt: null,
  };
}
