import { db } from "@/lib/db";

// Not a server action on purpose: it lives outside any "use server" file so
// it can't be called directly from the browser. Callers (onboardSchool,
// lead conversion) check permissions before using it.
export async function generateSchoolCode(name: string): Promise<string> {
  const initials =
    name
      .replace(/[^a-zA-Z ]/g, "")
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 4) || "SCH";

  for (let attempt = 0; attempt < 8; attempt++) {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const code = `${initials}${suffix}`;
    const existing = await db.school.findUnique({ where: { code } });
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique school code.");
}
