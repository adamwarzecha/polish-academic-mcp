import assert from "node:assert/strict";
import { test } from "node:test";
import { privateGate } from "../cloud/src/private-gate.js";
import { verifyPrivateOwnerPassword } from "../cloud/src/private-owner.js";
import type { CloudEnv } from "../cloud/src/env.js";

const env = { PRIVATE_OWNER_ID: "pamcp-owner", SESSION_SECRET: "a".repeat(43),
  PRIVATE_OWNER_PASSWORD: "b".repeat(32), PUBLIC_BASE_URL: "https://example.invalid" } as CloudEnv;
const gate = (path: string, method = "GET", config = env) =>
  privateGate(new Request("https://example.invalid" + path, { method }), config);
test("private gate permits modern MCP OAuth and login, no other account creation", () => {
  for (const [path, method] of [["/mcp","POST"], ["/mcp","GET"], ["/oauth/register","POST"],
    ["/oauth/token","POST"], ["/oauth/authorize","GET"], ["/api/auth/login","POST"],
    ["/.well-known/oauth-protected-resource/mcp","GET"], ["/login","GET"]]) {
    assert.equal(gate(path, method), null, path);
  }
  for (const path of ["/api/auth/register", "/api/auth/register/", "/api/auth/passkey/register-options",
    "/api/auth/passkey/register-verify", "/api/auth/orcid/start", "/api/search", "/api/fetch",
    "/api/admin", "/api/account", "/messages", "/sse"]) {
    assert.equal(gate(path,"POST")?.status,404,path);
  }
  assert.equal(gate("/api/auth/orcid/start")?.status,404);
});
test("private gate requires configuration and canonical origin", () => {
  assert.equal(gate("/mcp","POST",{...env,SESSION_SECRET:undefined})?.status,503);
  assert.equal(gate("/mcp","POST",{...env,PRIVATE_OWNER_ID:undefined})?.status,503);
  assert.equal(gate("/mcp","POST",{...env,REVIEWER_DEMO_EMAIL:"test@example.invalid"})?.status,503);
  assert.equal(gate("/mcp","POST",{...env,ORCID_CLIENT_ID:"test"})?.status,503);
  assert.equal(privateGate(new Request("https://other.invalid/mcp"),env)?.status,503);
});

test("private owner password is mandatory and compared by HMAC", async () => {
  assert.equal(gate("/mcp","POST",{...env,PRIVATE_OWNER_PASSWORD:undefined})?.status,503);
  assert.equal(gate("/mcp","POST",{...env,PRIVATE_OWNER_PASSWORD:"short"})?.status,503);
  assert.equal(await verifyPrivateOwnerPassword(env,"b".repeat(32)),true);
  assert.equal(await verifyPrivateOwnerPassword(env,"a".repeat(32)),false);
  assert.equal(await verifyPrivateOwnerPassword(env,undefined),false);
  assert.equal(await verifyPrivateOwnerPassword({...env,PRIVATE_OWNER_PASSWORD:undefined},"b".repeat(32)),false);
});
