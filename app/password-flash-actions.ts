"use server";

import { auth } from "@/auth";
import { clearPasswordFlash } from "@/lib/password-flash";

/** Called by LoginCredentials once it has shown a new account's temporary password, so it isn't shown again. */
export async function dismissPasswordFlash(): Promise<void> {
  const session = await auth();
  if (!session?.user) return;
  await clearPasswordFlash();
}
