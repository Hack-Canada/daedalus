import { createHash, randomBytes, randomInt } from "node:crypto";

export const hashSecret = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export const newToken = () => randomBytes(32).toString("base64url");

// No 0/O, 1/I/L or U, so a code survives being read aloud.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";

/** 12 characters, about 58 bits, shown as XXXX-XXXX-XXXX. */
export function newSponsorCode() {
  const letters = Array.from({ length: 12 }, () => ALPHABET[randomInt(30)]);
  return [0, 4, 8].map((i) => letters.slice(i, i + 4).join("")).join("-");
}

export const normalizeCode = (value: string) =>
  value.toUpperCase().replace(/[^0-9A-Z]/g, "");
