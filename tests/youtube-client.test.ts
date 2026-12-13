import test from "node:test";
import assert from "node:assert/strict";
import { youtubePage } from "../src/tools/youtube-client.js";
const key="FIXTURE_SECRET_NOT_REAL";
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
test("YouTube: key only in header, no redirects/cache, pagination, query encoding",async()=>{
 const fetcher:typeof fetch=async (input,init)=>{
  assert.match(String(input),/Szpital%20Po%C5%82udniowy/);
  assert.ok(!String(input).includes(key));
  assert.equal(new Headers(init?.headers).get("x-goog-api-key"),key);
  assert.equal(init?.method,"GET");assert.equal(init?.redirect,"error");assert.equal(init?.cache,"no-store");
  return response({items:[],nextPageToken:"next"});
 };
 const result=await youtubePage(key,"search",{part:"snippet",q:"Szpital Południowy",type:"video",maxResults:2},fetcher);
 assert.equal(result.nextPageToken,"next");assert.ok(!JSON.stringify(result).includes(key));
});
test("YouTube: blocked comments and quotas not empty results; no raw secrets in errors",async()=>{
 for(const reason of ["commentsDisabled","quotaExceeded"]){
  const fetcher:typeof fetch=async()=>response({error:{message:key,errors:[{reason}]}},403);
  await assert.rejects(youtubePage(key,"commentThreads",{part:"snippet",videoId:"abcdefghijk"},fetcher),e=>e instanceof Error&&e.message==="YouTube: HTTP 403 "+reason+".");
 }
});
test("YouTube: reject credential override, missing key, invalid shape",async()=>{
 const fetcher:typeof fetch=async()=>response({notItems:[]});
 await assert.rejects(youtubePage(key,"search",{key:"override"},fetcher),/niedozwolony parametr/);
 await assert.rejects(youtubePage(undefined,"search",{},fetcher),/brak sekretu/);
 await assert.rejects(youtubePage(key,"search",{},fetcher),/nieprawidłowy schemat/);
});
test("YouTube: explicit replies with parent ID and opaque pagination token",async()=>{
 const fetcher:typeof fetch=async(input)=>{
  const u=new URL(String(input));assert.equal(u.pathname,"/youtube/v3/comments");
  assert.equal(u.searchParams.get("parentId"),"parent");assert.equal(u.searchParams.get("pageToken"),"next");
  assert.ok(!u.searchParams.get("fields")?.includes("authorChannelId"));return response({items:[]});
 };
 await youtubePage(key,"comments",{part:"snippet",parentId:"parent",pageToken:"next",textFormat:"plainText"},fetcher);
});

test("YouTube: public caption listing independent of caption flag; no download or secret in URL", async () => {
  const fetcher: typeof fetch = async (input, init) => {
    const u = new URL(String(input));
    assert.equal(u.pathname, "/youtube/v3/captions");
    assert.equal(u.searchParams.get("part"), "snippet");
    assert.equal(u.searchParams.get("videoId"), "abcdefghijk");
    assert.match(u.searchParams.get("fields") ?? "", /trackKind/);
    assert.equal(u.searchParams.has("key"), false);
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), key);
    assert.equal(init?.method, "GET");
    return response({ items: [{ id: "track-fixture", snippet: { language: "pl", trackKind: "ASR" } }] });
  };
  const page = await youtubePage(key, "captions", {part:"snippet",videoId:"abcdefghijk"}, fetcher);
  assert.equal(page.items.length, 1);
  const empty: typeof fetch = async () => response({items:[]});
  assert.equal((await youtubePage(key,"captions",{part:"snippet",videoId:"abcdefghijk"},empty)).items.length,0);
  const denied: typeof fetch = async () => response({error:{errors:[{reason:"forbidden"}]}},403);
  await assert.rejects(youtubePage(key,"captions",{part:"snippet",videoId:"abcdefghijk"},denied),/HTTP 403 forbidden/);
});
