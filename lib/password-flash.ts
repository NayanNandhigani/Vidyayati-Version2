import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

// One-time hand-over of a new account's temporary password across a
// redirect (create account -> account page). The password is never stored
// readable in the database, so the action that generates it parks it here
// for the next page: an encrypted, httpOnly cookie that lives at most ten
// minutes, is tied to one username, and is cleared as soon as the page has
// shown it (see components/LoginCredentials.tsx + app/password-flash-actions.ts).

const COOKIE = "vy_pw_flash";
const MAX_AGE_SECONDS = 600;

function key(): Buffer {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHash("sha256").update(`password-flash:${secret}`).digest();
}

function seal(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

function open(sealed: string): string | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Call from a server action, before redirecting to the page that shows the account. */
export async function setPasswordFlash(username: string, password: string): Promise<void> {
  const store = await cookies();
  store.set(COOKIE, seal(JSON.stringify({ u: username, p: password, t: Date.now() })), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

/** The parked temporary password for this username, if it is still fresh. Read-only (safe in server components). */
export async function readPasswordFlash(username: string): Promise<string | null> {
  const store = await cookies();
  const sealed = store.get(COOKIE)?.value;
  if (!sealed) return null;
  const json = open(sealed);
  if (!json) return null;
  try {
    const { u, p, t } = JSON.parse(json) as { u: string; p: string; t: number };
    if (u !== username || Date.now() - t > MAX_AGE_SECONDS * 1000) return null;
    return p;
  } catch {
    return null;
  }
}

/** Removes the parked password (server actions / route handlers only). */
export async function clearPasswordFlash(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
}
