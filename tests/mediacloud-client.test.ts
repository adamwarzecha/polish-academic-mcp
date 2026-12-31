import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import { createMemoryCacheStore } from "../src/cache.js";
import { mediaCloudRequest } from "../src/tools/mediacloud-client.js";
const key="test-secret", date={start:"2026-06-10",end:"2026-06-16",q:'"Szpital Południowy"',platform:"onlinenews-mediacloud",cs:"123"};
const story={id:"story-id",url:"https://example.com/article",title:"Test",text:"DO NOT RETURN",strongly_recommended:{ad:"DO NOT RETURN"},publish_date:"2026-06-12",indexed_date:"2026-06-12T10:00:00Z"};
function mock(result:unknown,status=200,headers?:Record<string,string>):typeof fetch{
 return async (u,opts)=>{
   assert.equal(new URL(String(u)).hostname,"search.mediacloud.org");assert.ok(!String(u).includes(key));
   assert.equal(new Headers(opts?.headers).get("Authorization"),"Token "+key);
   assert.equal(opts?.redirect,"error");
   return new Response(JSON.stringify(result),{status,headers});
 };
}
test("story list preserves provenance and cursor, strips text and extras",async()=>{
 const out=await mediaCloudRequest(key,"search/story-list",date,mock({stories:[story],pagination_token:"next",ad:"DO NOT RETURN"}));
 assert.equal(out.next_pagination_token,"next");assert.equal(out.stories[0].url,story.url);assert.ok(!JSON.stringify(out).includes("DO NOT RETURN"));
});
test("directory pagination and count",async()=>{
 const list=await mediaCloudRequest(key,"sources/collections/",{name:"Poland",limit:1,offset:0},mock({count:2,next:"https://search.mediacloud.org/api/sources/collections/?offset=1",results:[{id:123,name:"Poland",notes:"DO NOT RETURN"}]}));
 assert.equal(list.next_offset,1);assert.equal(list.results[0].id,123);assert.ok(!JSON.stringify(list).includes("DO NOT RETURN"));
 const count=await mediaCloudRequest(key,"search/total-count",date,mock({count:{relevant:12,total:50}}));assert.deepEqual(count.count,{relevant:12,total:50});
});
test("fails closed and honours provider limit without retry",async()=>{
 await assert.rejects(mediaCloudRequest(undefined,"search/story-list",date,mock({})),/brak sekretu/);
 await assert.rejects(mediaCloudRequest(key,"search/story-list",{...date,expanded:1},mock({})),/niedozwolony parametr/);
 await assert.rejects(mediaCloudRequest(key,"search/story-list",date,mock({error:key},429,{"Retry-After":"60"})),e=>e instanceof Error&&!e.message.includes(key)&&/429.*60/.test(e.message));
 await assert.rejects(mediaCloudRequest(key,"search/story-list",date,mock({stories:[story]})),/kursora/);
});
test("existing PAMCP router: find collections, scoped historical search, deny unbounded query",async()=>{
 const originalFetch=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async (input,opts)=>{
   const u=new URL(String(input));assert.equal(u.hostname,"search.mediacloud.org");assert.equal(new Headers(opts?.headers).get("Authorization"),"Token "+key);calls++;
   if(u.pathname==="/api/sources/collections/"){
     assert.equal(u.searchParams.get("name"),"Poland");return new Response(JSON.stringify({count:1,next:null,results:[{id:123,name:"Poland"}]}));
   }
   assert.equal(u.pathname,"/api/search/story-list");assert.equal(u.searchParams.get("q"),date.q);assert.equal(u.searchParams.get("cs"),"123");assert.equal(u.searchParams.get("start"),date.start);assert.equal(u.searchParams.has("expanded"),false);
   return new Response(JSON.stringify({stories:[story],pagination_token:null}));
 };
 const server=createServer({CACHE_KV:createMemoryCacheStore(),MEDIACLOUD_API_KEY:key},{sources:["mediacloud"],mode:"router",saveDocuments:false});
 const client=new Client({name:"mediacloud-test",version:"1.0.0"});
 const [a,b]=InMemoryTransport.createLinkedPair();
 try{
  await server.connect(a);await client.connect(b);
  const c=await client.callTool({name:"search",arguments:{operation:"mediacloud_collections",filters:{query:"Poland"},format:"raw"}});
  assert.ok(!c.isError,JSON.stringify(c));assert.match(JSON.stringify(c),/Poland/);
  const s=await client.callTool({name:"search",arguments:{query:date.q,sources:["mediacloud"],filters:{from:date.start,to:date.end,collection_ids:[123]},format:"raw"}});
  assert.ok(!s.isError,JSON.stringify(s));assert.match(JSON.stringify(s),/example.com/); assert.ok(!JSON.stringify(s).includes("REKORDY DO POGŁĘBIENIA"));
  const denied=await client.callTool({name:"search",arguments:{operation:"mediacloud_search",filters:{query:date.q,from:date.start,to:date.end},format:"raw"}});
  assert.ok(denied.isError||JSON.stringify(denied).includes("wskaż kolekcję"),JSON.stringify(denied));assert.equal(calls,2);
 }finally{await client.close();await server.close();globalThis.fetch=originalFetch;}
});
