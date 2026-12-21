import { randomInt } from "node:crypto";

// A one-off password for a new or reset login (Nayan, 2026-12-13: "random
// password per account, shown to admin once", replacing the shared 12345).
// Only the hash is stored; the plain value is shown to the admin a single
// time and the person must choose their own at first sign-in.
//
// Letters and digits that are easy to read aloud and copy: no 0/O, 1/l/I.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
export const RANDOM_PASSWORD_LENGTH = 10;

export function generateRandomPassword(length = RANDOM_PASSWORD_LENGTH): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}
