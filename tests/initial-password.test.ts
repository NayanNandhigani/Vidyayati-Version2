import { describe, it, expect } from "vitest";
import bcrypt from "bcryptjs";
import { passwordStatus } from "@/lib/initial-password-value";
import { generateTemporaryPassword, TEMP_PASSWORD_LENGTH } from "@/lib/initial-password";
import { newPasswordSchema } from "@/lib/validation";

describe("password workflow", () => {
  it("gives every account its own random temporary password (no shared 12345)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const p = generateTemporaryPassword();
      expect(p).toHaveLength(TEMP_PASSWORD_LENGTH);
      expect(p).toMatch(/^[A-HJ-NP-Za-km-np-z2-9]+$/); // no look-alikes 0 O 1 l I
      seen.add(p);
    }
    expect(seen.size).toBe(200);
  });
  it("never exposes a password in what the admin sees, only whether it is temporary", () => {
    expect(passwordStatus({ usesInitialPassword: true, passwordChangedAt: null })).toEqual({ initial: true });
    const changed = new Date("2026-10-09T08:00:00Z");
    expect(passwordStatus({ usesInitialPassword: false, passwordChangedAt: changed })).toEqual({ initial: false, changedAt: changed.toISOString() });
  });
  it("won't let anyone keep 12345 as their own password", () => {
    expect(newPasswordSchema.safeParse({ newPassword: "12345", username: "nayan" }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ newPassword: "Sunrise#2026", username: "nayan" }).success).toBe(true);
  });
  it("stores the temporary password hashed, never as plain text", async () => {
    const { initialPasswordFields } = await import("@/lib/initial-password");
    const { password, data } = await initialPasswordFields();
    expect(data.passwordHash).not.toContain(password);
    expect(await bcrypt.compare(password, data.passwordHash)).toBe(true);
    expect(await bcrypt.compare("12345", data.passwordHash)).toBe(false);
    expect(data).toMatchObject({ usesInitialPassword: true, mustChangePassword: true, setupTokenHash: null, failedLoginCount: 0, lockedUntil: null });
  });
});
