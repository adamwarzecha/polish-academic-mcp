import { readFileSync, writeFileSync } from "node:fs";

const d1 = process.env.PAMCP_D1_ID ?? "";
const kv = process.env.PAMCP_KV_ID ?? "";
const url = process.env.PAMCP_BASE_URL ?? "";
if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(d1)) throw new Error("Missing/invalid PAMCP_D1_ID");
if (!/^[0-9a-f]{32}$/.test(kv)) throw new Error("Missing/invalid PAMCP_KV_ID");
if (!/^https:\/\/pamcp-private\.[a-z0-9-]+\.workers\.dev$/.test(url)) throw new Error("Invalid PAMCP_BASE_URL");
const input = new URL("../cloud/wrangler.private.example.jsonc", import.meta.url);
const output = new URL("../cloud/wrangler.private.generated.jsonc", import.meta.url);
const text = readFileSync(input, "utf8")
  .replace("REPLACE_WITH_OWN_D1_UUID", d1)
  .replace("REPLACE_WITH_OWN_KV_ID", kv)
  .replace("https://replace.invalid", url);
if (!text.includes('"workers_dev": true') || !text.includes('"preview_urls": false')) throw new Error("Expected existing private endpoint and disabled preview URLs");
writeFileSync(output, text, {mode: 0o600});
console.log("Private production config generated; existing endpoint retained, preview URLs disabled.");
