import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Every function exported from a "use server" file is a public endpoint:
// Next.js lets anyone call it directly with its action id, whatever page it
// was written for. So each one must check who is calling itself. This test
// fails when a new server action forgets to (security review 2026-12,
// findings 1 and 3: onboardSchool, recordSubscriptionPayment and
// createInvoice had no check at all).

const ROOT = path.resolve(__dirname, "..");

// Actions that are meant to work without a signed-in user, with the reason.
const PUBLIC_ACTIONS: Record<string, string> = {
  "app/app/actions.ts#signOutAction": "signing out needs no permission",
  "app/setup-account/actions.ts#completeAccountSetup": "protected by a one-time setup token instead of a session",
};

// Any of these calls counts as a check. getScopedDb() throws without a
// signed-in school user, so it only counts for the school portal, and only
// together with a role or module check (see SCHOOL_CHECK below).
const SCHOOL_CHECK = /\b(requireModuleAccess|requireAdmin|requireParent\w*|requireFeature|guard|auth|assert\w+|require[A-Z]\w*)\s*\(/;
// Own-account actions (Settings) only need a signed-in session.
const PLATFORM_CHECK = /\b(requirePlatformModuleAccess|requireSuperAdmin|assertSuperAdmin|guard)\s*\(|role\s*!==\s*"SUPER_ADMIN"|!session\?\.user\)/;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function serverActionFiles(): string[] {
  return ["app", "lib", "components"]
    .flatMap((d) => walk(path.join(ROOT, d)))
    .filter((f) => /^\s*["']use server["']/.test(fs.readFileSync(f, "utf8")));
}

/** Splits a file into [name, body] for each exported function. */
function exportedFunctions(src: string): [string, string][] {
  const parts = src.split(/(?=export\s+(?:async\s+)?function\s+\w+|export\s+const\s+\w+\s*=\s*async)/);
  return parts.slice(1).map((p) => [p.match(/(?:function|const)\s+(\w+)/)![1], p]);
}

/** Bodies of the file's own non-exported helpers (e.g. `async function guard()`). */
function localHelpers(src: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /^async function (\w+)\s*\([^)]*\)[^{]*\{([\s\S]*?)^\}/gm;
  for (const m of src.matchAll(re)) map.set(m[1], m[2]);
  return map;
}

describe("server actions check who is calling", () => {
  const files = serverActionFiles();

  it("finds the server action files", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("every exported server action has a permission check", () => {
    const missing: string[] = [];
    for (const file of files) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      const src = fs.readFileSync(file, "utf8");
      const helpers = localHelpers(src);
      const isPlatform = rel.startsWith("app/super-admin/");
      for (const [name, body] of exportedFunctions(src)) {
        if (PUBLIC_ACTIONS[`${rel}#${name}`]) continue;
        // Expand calls to the file's own helpers one level deep.
        let expanded = body;
        for (const [h, hb] of helpers) if (new RegExp(`\\b${h}\\s*\\(`).test(body)) expanded += hb;
        const ok = (isPlatform ? PLATFORM_CHECK : SCHOOL_CHECK).test(expanded);
        if (!ok) missing.push(`${rel}#${name}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
