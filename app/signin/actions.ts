"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import { db } from "@/lib/db";
import { homeForRole } from "@/lib/home-for-role";

export type LoginState = { error?: string; redirectTo?: string };

export async function loginAction(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const username = formData.get("username");
  const password = formData.get("password");

  if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
    return { error: "Enter your username and password." };
  }

  try {
    await signIn("credentials", { username, password, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) {
      // Only a real "authorize() returned null" means bad credentials.
      // Anything else (DB unreachable, missing AUTH_SECRET, etc.) is a
      // server misconfiguration — log the real cause instead of masking
      // it as "wrong password", which makes that class of bug undebuggable.
      if (error.type === "CredentialsSignin") {
        return { error: "Incorrect username or password. After 5 wrong tries in a row, sign-in is paused for 15 minutes." };
      }
      console.error("Sign-in failed with a non-credentials auth error:", error);
      return { error: "Sign-in is temporarily unavailable. Please try again shortly." };
    }
    throw error;
  }

  // Decide where to go from the account that just signed in, not from
  // auth(): inside this same request auth() still reads the browser's
  // previous session cookie, so signing in as a school account while a
  // Super Admin session was open used to land back on the Super Admin
  // portal. The browser then does a full page load (see LoginForm.tsx) so
  // the next page is rendered with the new session cookie only.
  const user = await db.user.findUnique({
    where: { username: username.trim().toLowerCase() },
    select: { role: true },
  });
  return { redirectTo: homeForRole(user?.role) };
}
