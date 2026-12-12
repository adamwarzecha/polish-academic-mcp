import type { CloudEnv } from "./env.js";

/** Only private mode: high-entropy owner credential kept as a Worker secret.
 * HMAC verification avoids timing-sensitive string comparison and expensive
 * password derivation on the Free CPU budget. Never accept a short password.
 */
export async function verifyPrivateOwnerPassword(env: CloudEnv, supplied: unknown): Promise<boolean> {
  const expected = env.PRIVATE_OWNER_PASSWORD;
  const keyMaterial = env.SESSION_SECRET;
  if (!env.PRIVATE_OWNER_ID || !expected || expected.length < 32 || expected.length > 256
    || !keyMaterial || keyMaterial.length < 43 || typeof supplied !== "string"
    || supplied.length > 256) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(keyMaterial),
    {name:"HMAC",hash:"SHA-256"}, false, ["sign","verify"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode("pamcp-owner-login:" + expected));
  return crypto.subtle.verify("HMAC", key, signature, encoder.encode("pamcp-owner-login:" + supplied));
}
