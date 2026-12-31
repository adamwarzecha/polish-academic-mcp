import { test } from "node:test";
import assert from "node:assert/strict";
import { freeNewsRequest } from "../src/tools/freenews-client.js";
const key="test-secret";
const article={id:"provider-md5",url:"https://example.com/news?s=1",title:"Test",published_at:"2026-12-29T12:00:00Z",date_source:"jsonld",text:"Mock text"};
function mock(result: unknown, status=200, headers?: Record<string,string>): typeof fetch {
  return async (u,opts) => {
    assert.equal(new URL(String(u)).hostname,"freenewsapi.ai");
    assert.ok(!String(u).includes(key));
    assert.equal(new Headers(opts?.headers).get("Authorization"),"Bearer "+key);
    assert.equal(opts?.redirect,"error");
    return new Response(JSON.stringify(result),{status,headers});
  };
}
test("discovery preserves provenance but never returns body", async()=>{
 const out=await freeNewsRequest(key,"search",{q:"Uniwersytet Śląski",size:1,offset:0,full_text:false},mock({total:2,strongly_recommended:{tool:"ad"},results:[{...article,strongly_recommended:{tool:"ad"}}]},200,{"X-History-Days":"30","X-Data-Delay-Hours":"24"}));
 assert.equal(out.history_days,"30");
 assert.equal(out.delay_hours,"24");
 assert.equal(out.next_offset_candidate,1);
 assert.equal(out.results[0].get_record,"freenews:"+article.url);
 assert.equal(out.results[0].text_status,"NOT_REQUESTED");
 assert.ok(!JSON.stringify(out).includes("Mock text"));
 assert.ok(!JSON.stringify(out).includes("strongly_recommended"));
});
test("article body remains unverified, missing body is explicit",async()=>{
 const out=await freeNewsRequest(key,"article",{url:article.url,full_text:true},mock({...article,strongly_recommended:{tool:"ad"}}));
 assert.equal(out.article.text_status,"PROVIDER_TEXT_UNVERIFIED");
 assert.equal(out.article.text,"Mock text");
 assert.ok(!JSON.stringify(out).includes("strongly_recommended"));
 await assert.rejects(freeNewsRequest(key,"article",{url:"https://example.com/other",full_text:true},mock(article)),/inny adres/);
 const missing=await freeNewsRequest(key,"article",{url:article.url,full_text:true},mock({...article,text:null}));
 assert.equal(missing.article.text_status,"NO_BODY_RETURNED");
});
test("credentials, parameters and upstream failures fail closed",async()=>{
 await assert.rejects(freeNewsRequest(undefined,"search",{},mock({})),/brak sekretu/);
 await assert.rejects(freeNewsRequest(key,"search",{apikey:"leak"},mock({})),/niedozwolony parametr/);
 await assert.rejects(freeNewsRequest(key,"search",{},mock({detail:key},429,{"Retry-After":"10"})),e=>e instanceof Error && !e.message.includes(key) && /429.*10/.test(e.message));
 await assert.rejects(freeNewsRequest(key,"search",{},mock({unexpected:[]})),/brak listy/);
});
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import { createMemoryCacheStore } from "../src/cache.js";
test("MCP search and get_record use existing router with exact URL", async () => {
 const originalFetch=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async (input,opts) => {
   const url=new URL(String(input));
   assert.equal(url.hostname,"freenewsapi.ai");
   assert.equal(new Headers(opts?.headers).get("Authorization"),"Bearer "+key);
   calls++;
   if(url.pathname==="/v1/search"){
     assert.equal(url.searchParams.get("q"),"Uniwersytet Śląski");
     assert.equal(url.searchParams.get("country"),"PL");
     assert.equal(url.searchParams.get("full_text"),"false");
     return new Response(JSON.stringify({total:1,results:[article]}));
   }
   assert.equal(url.pathname,"/v1/article");
   assert.equal(url.searchParams.get("url"),article.url);
   return new Response(JSON.stringify(article));
 };
 const server=createServer({CACHE_KV:createMemoryCacheStore(),FREENEWS_API_KEY:key},{sources:["freenews"],mode:"router",saveDocuments:false});
 const client=new Client({name:"freenews-test",version:"1.0.0"});
 const [a,b]=InMemoryTransport.createLinkedPair();
 try {
   await server.connect(a);
   await client.connect(b);
   const found=await client.callTool({name:"search",arguments:{query:"Uniwersytet Śląski",sources:["freenews"],filters:{country:"PL"},format:"raw"}});
   assert.ok(!found.isError, JSON.stringify(found));
   assert.match(JSON.stringify(found),/freenews:/);
   const got=await client.callTool({name:"get_record",arguments:{id:"freenews:"+article.url,format:"raw"}});
   assert.ok(!got.isError, JSON.stringify(got));
   assert.match(JSON.stringify(got),/PROVIDER_TEXT_UNVERIFIED/);
   assert.equal(calls,2);
 } finally {
   await client.close();
   await server.close();
   globalThis.fetch=originalFetch;
 }
});
