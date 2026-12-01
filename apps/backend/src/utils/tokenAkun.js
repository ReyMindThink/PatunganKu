// Token buram untuk refresh token dan token akun (K46, K50): 32 byte acak, base64url. Hanya
// hash SHA-256 heksadesimalnya yang disimpan. Murni selain sumber acak, yang dapat disuntik.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SESI } from "../config/constants.js";

export const buatTokenMentah = (acak = randomBytes) => acak(SESI.TOKEN_BYTE).toString("base64url");
export const hashToken = (token) => createHash("sha256").update(token, "utf8").digest("hex");
export const buatFamilyId = () => randomUUID();

// Email lama pada pemberitahuan ganti email: huruf pertama dan domain saja ("r***@example.com").
export function samarkanEmail(email) {
  const [lokal, domain] = String(email).split("@");
  if (domain === undefined || lokal === "") return "***";
  return lokal[0] + "***@" + domain;
}
