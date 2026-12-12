import type { CloudEnv } from "./env.js";

const metadata = [
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
  "/.well-known/openid-configuration",
];

function reject(status: number): Response {
  return new Response(null, { status, headers: { "cache-control": "no-store" } });
}

/** Fail closed: no public signup, no demo, no legacy/public query routes.
 * Only the dedicated private entrypoint uses this gate.
 */
export function privateGate(request: Request, env: CloudEnv): Response | null {
  const owner = env.PRIVATE_OWNER_ID?.trim();
  const secret = env.SESSION_SECRET?.trim();
  const password = env.PRIVATE_OWNER_PASSWORD;
  if (!owner || !password || password.length < 32 || password.length > 256 || !secret || secret.length < 43 || secret.startsWith("dev-only-")
      || env.REVIEWER_DEMO_EMAIL || env.REVIEWER_DEMO_PASSWORD
      || env.ORCID_CLIENT_ID || env.ORCID_CLIENT_SECRET) return reject(503);
  const url = new URL(request.url);
  let base: URL;
  try {
    base = new URL(env.PUBLIC_BASE_URL ?? "");
  } catch {
    return reject(503);
  }
  if (base.protocol !== "https:" || base.pathname !== "/" || base.search || base.hash
      || base.username || base.password || url.origin !== base.origin) return reject(503);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  if (path === "/mcp" && ["GET", "POST", "DELETE", "OPTIONS"].includes(method)) return null;
  if (method === "GET" && metadata.some(p => path === p || path === p + "/mcp")) return null;
  if (path === "/oauth/authorize" && ["GET", "POST"].includes(method)) return null;
  if (method === "POST" && ["/oauth/register", "/oauth/token", "/api/auth/login", "/api/auth/logout"].includes(path)) return null;
  if (method === "GET" && ["/api/auth/me", "/api/health"].includes(path)) return null;
  if (["GET", "HEAD"].includes(method) && (path === "/" || path === "/login"
      || path === "/favicon.ico" || path.startsWith("/assets/") || path.startsWith("/_astro/"))) return null;
  return reject(404);
}
