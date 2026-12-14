import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { cache } from "react";
import { db } from "@/lib/db";
import { authConfig } from "./auth.config";

// Sign-in lockout (security review 2026-12, finding 5): after this many wrong
// passwords in a row the account can't sign in for LOCK_MINUTES. The sign-in
// page says the same generic thing either way, so it doesn't reveal which
// usernames exist. A Vercel firewall rate limit should sit in front of this.
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

// Is this signed-in account still allowed in? Checked on every server-side
// session read (finding 6): a deactivated user or a school whose login was
// blocked is signed out on their next page load or action, instead of
// keeping access until the session cookie expires. Cached per request.
const accountStillActive = cache(async (userId: string): Promise<boolean> => {
  try {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { status: true, school: { select: { loginBlocked: true } } },
    });
    return !!user && user.status === "ACTIVE" && !user.school?.loginBlocked;
  } catch (err) {
    // Database unreachable: don't sign everyone out over a blip. Pages that
    // need data will fail on their own; a real block is enforced again on
    // the next request that can reach the database.
    console.error("Session status check failed:", err);
    return true;
  }
});

export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    // Node-runtime only (middleware uses auth.config.ts, which can't reach
    // the database). Returning null clears the session.
    async jwt(params) {
      const token = await authConfig.callbacks!.jwt!(params);
      if (!token || params.user || !token.sub) return token; // a fresh sign-in was just checked by authorize()
      return (await accountStillActive(token.sub)) ? token : null;
    },
  },
  providers: [
    Credentials({
      credentials: {
        username: { label: "Username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const username = credentials?.username;
        const password = credentials?.password;
        if (typeof username !== "string" || typeof password !== "string") {
          return null;
        }

        const user = await db.user.findUnique({
          where: { username: username.trim().toLowerCase() },
          include: { school: { select: { loginBlocked: true } } },
        });
        if (!user || user.status !== "ACTIVE" || user.school?.loginBlocked) {
          return null;
        }
        if (user.lockedUntil && user.lockedUntil > new Date()) {
          return null;
        }

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) {
          // Atomic increment, so parallel guesses can't slip past the limit.
          const updated = await db.user
            .update({ where: { id: user.id }, data: { failedLoginCount: { increment: 1 } }, select: { failedLoginCount: true } })
            .catch(() => null);
          if (updated && updated.failedLoginCount >= MAX_FAILED_LOGINS) {
            await db.user
              .update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } })
              .catch(() => {});
          }
          return null;
        }

        if (user.failedLoginCount > 0 || user.lockedUntil) {
          await db.user
            .update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } })
            .catch(() => {});
        }

        await db.user
          .update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
          .catch(() => {});
        await db.activityLog
          .create({ data: { userId: user.id, schoolId: user.schoolId, type: "LOGIN" } })
          .catch(() => {});

        return {
          id: user.id,
          name: user.name,
          username: user.username,
          email: user.email,
          role: user.role,
          schoolId: user.schoolId,
          mustChangePassword: user.mustChangePassword,
        };
      },
    }),
  ],
});
