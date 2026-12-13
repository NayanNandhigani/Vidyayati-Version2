// Kept for existing imports: an admin reset puts the account on a new random
// temporary password (lib/initial-password.ts) and returns it, to show once.
import { resetToInitialPassword } from "@/lib/initial-password";

export async function resetPasswordToDefault(userId: string): Promise<string> {
  return resetToInitialPassword(userId);
}
