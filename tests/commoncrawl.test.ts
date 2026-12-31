import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import { createMemoryCacheStore } from "../src/cache.js";
import { listCrawlIndexes,lookupCrawl } from "../src/tools/commoncrawl.js";
const id="CC-MAIN-2025-43", url="https://commoncrawl.org/get-started";
const capture={url,timestamp:"20251016192109",mime:"text/html",status:"200",length:"12695",offset:"160581106",filename:"crawl-data/CC-MAIN-2025-43/segments/1759648664410.92/warc/CC-MAIN-20251016175923-20251016205923-00549.warc.gz",text:"NOT_RETURNED"};
function mock(body:string,status=200,headers?:Record<string,string>):typeof fetch{return async(input,opts)=>{assert.equal(new URL(String(input)).origin,"https://index.commoncrawl.org");assert.equal(opts?.redirect,"error");return new Response(body,{status,headers});};}
test("Common Crawl: catalogue, exact lookup, provenance, range",async()=>{
 const indexes=await listCrawlIndexes(1,0,mock(JSON.stringify([{id,name:"October 2025",extra:"NOT_RETURNED"},{id:"CC-MAIN-2025-38"}])));assert.equal(indexes.next_offset,1);assert.equal(indexes.indexes[0].id,id);assert.ok(!JSON.stringify(indexes).includes("NOT_RETURNED"));
 const r=await lookupCrawl(id,url,undefined,undefined,1,mock(JSON.stringify(capture)+"\n"+JSON.stringify(capture)));assert.equal(r.provider_rows,2);assert.equal(r.truncated,true);assert.equal(r.captures[0].range,"bytes=160581106-160593800");assert.ok(!JSON.stringify(r).includes("NOT_RETURNED"));
});
test("Common Crawl: no retry, no wildcard or invalid index; valid empty distinguished from errors",async()=>{
 let requests=0;const fail:typeof fetch=async()=>{requests++;return new Response("Slow Down",{status:503});};
 await assert.rejects(lookupCrawl(id,url,undefined,undefined,1,fail),/503/);assert.equal(requests,1);
 await assert.rejects(lookupCrawl(id,"https://example.com/*",undefined,undefined,1,fail),/dokładny publiczny/);
 await assert.rejects(lookupCrawl("../../etc/passwd",url,undefined,undefined,1,fail),/wybierz indeks/);assert.equal(requests,1);
 const empty=await lookupCrawl(id,url,undefined,undefined,5,mock('{"message":"No Captures found for: test"}',404));assert.deepEqual(empty.captures,[]);
 await assert.rejects(lookupCrawl(id,url,undefined,undefined,5,mock("Bad index",404)),/404/);
 await assert.rejects(lookupCrawl(id,url,undefined,undefined,5,mock("x".repeat(524289))),/zbyt duża/);
});
test("Common Crawl: explicit operation in router; no archive lookup in keyword fan-out",async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(input)=>{calls++;const u=new URL(String(input));assert.equal(u.origin,"https://index.commoncrawl.org");assert.equal(u.searchParams.get("url"),url);assert.equal(u.searchParams.get("matchType"),"exact");return new Response(JSON.stringify(capture));};
 const server=createServer({CACHE_KV:createMemoryCacheStore()},{sources:["commoncrawl"],mode:"router",saveDocuments:false});const client=new Client({name:"cc-test",version:"1.0.0"});const [a,b]=InMemoryTransport.createLinkedPair();try{await server.connect(a);await client.connect(b);const s=await client.callTool({name:"search",arguments:{operation:"commoncrawl_lookup",filters:{query:url,index:id},format:"raw"}});assert.ok(!s.isError,JSON.stringify(s));assert.match(JSON.stringify(s),/160581106/);await client.callTool({name:"search",arguments:{sources:["commoncrawl"],query:"University",format:"raw"}});assert.equal(calls,1);}finally{await client.close();await server.close();globalThis.fetch=original;}
});
test("Common Crawl: bounded capture verifies target, timestamp and exact range",async()=>{
 const {fetchCrawlCapture}=await import("../src/tools/commoncrawl.js");const {gzipSync}=await import("node:zlib");const http="HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<html><p>Archive example</p></html>";const w=`WARC/1.0\r\nWARC-Type: response\r\nWARC-Target-URI: ${url}\r\nWARC-Date: 2025-10-16T19:21:09Z\r\nContent-Length: ${Buffer.byteLength(http)}\r\n\r\n${http}\r\n\r\n`;const packed=gzipSync(w);const a={query:url,filename:capture.filename,offset:10,length:packed.length,timestamp:capture.timestamp,public_access_confirmed:true};
 let calls=0;const f:typeof fetch=async(input,opts)=>{calls++;assert.equal(new URL(String(input)).origin,"https://data.commoncrawl.org");assert.equal(new Headers(opts?.headers).get("Range"),`bytes=10-${10+packed.length-1}`);return new Response(new Uint8Array(packed),{status:206,headers:{"Content-Range":`bytes 10-${10+packed.length-1}/999999`}});};
 const r=await fetchCrawlCapture(a,f);assert.match(r.text,/Archive example/);assert.equal(r.status,"ARCHIVE_TEXT_UNVERIFIED");assert.match(r.compressed_sha256,/^[a-f0-9]{64}$/);await assert.rejects(fetchCrawlCapture({...a,query:"https://example.com/"},f),/niezgodność/);await assert.rejects(fetchCrawlCapture({...a,public_access_confirmed:false},f),/potwierdzeniu/);assert.equal(calls,2);
});
