"use server";

import { auth } from "@/auth";
import { getScopedDb } from "@/lib/tenant-db";
import { requireModuleAccess } from "@/lib/permissions";
import { requireFeature } from "@/lib/feature-flags";
import { issueBook, returnBook } from "./actions";
import { UserError, runAction } from "@/lib/action-result";

async function schoolId() {
  const session = await auth();
  return session!.user.schoolId!;
}

/**
 * Scan-style issue: a barcode scanner types the accession number followed by
 * Enter, same as manual keyboard entry. Resolves it to a book id and defers
 * to the existing, untouched `issueBook` action for the actual transaction.
 */
export async function issueBookByAccession(studentId: string, accessionNo: string) {
  return runAction(async () => {
    await requireModuleAccess("Library", "EDIT");
    await requireFeature(await schoolId(), "library.barcodesAndFines");
    const sdb = await getScopedDb();

    const book = await sdb.libraryBook.findFirst({ where: { accessionNo: accessionNo.trim() } });
    if (!book) throw new UserError(`No book found with accession no. "${accessionNo.trim()}".`);

    await issueBook(studentId, book.id);
  }, "issueBookByAccession");
}

/** Scan-style return: resolve the accession no. to its single active loan, then return it. */
export async function returnBookByAccession(accessionNo: string) {
  return runAction(async () => {
    await requireModuleAccess("Library", "EDIT");
    await requireFeature(await schoolId(), "library.barcodesAndFines");
    const sdb = await getScopedDb();

    const book = await sdb.libraryBook.findFirst({ where: { accessionNo: accessionNo.trim() } });
    if (!book) throw new UserError(`No book found with accession no. "${accessionNo.trim()}".`);

    const circs = await sdb.libraryCirculation.findMany({ where: { bookId: book.id, status: "ISSUED" } });
    if (circs.length === 0) throw new UserError(`"${book.title}" has no active loan to return.`);
    if (circs.length > 1) throw new UserError(`"${book.title}" has multiple active loans — return manually from the list below.`);

    await returnBook(circs[0].id);
  }, "returnBookByAccession");
}

/** Looks up a book's title/author from its ISBN via the free Open Library API. Never throws for a "not found" or network failure — always falls back to manual entry. */
export async function lookupIsbn(isbn: string): Promise<{ title?: string; author?: string; error?: string }> {
  await requireModuleAccess("Library", "EDIT");
  await requireFeature(await schoolId(), "library.isbnLookup");

  const clean = isbn.replace(/[^0-9Xx]/g, "");
  if (!clean) return { error: "Enter a valid ISBN first." };

  try {
    const res = await fetch(`https://openlibrary.org/api/books?bibkeys=ISBN:${clean}&format=json&jscmd=data`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return { error: "Lookup service unavailable — enter details manually." };
    const data = await res.json();
    const entry = data[`ISBN:${clean}`];
    if (!entry) return { error: "No match found for that ISBN — enter details manually." };
    return { title: entry.title, author: entry.authors?.[0]?.name };
  } catch {
    return { error: "Couldn't reach the lookup service — enter details manually." };
  }
}
