import test from "node:test";
import assert from "node:assert/strict";
import {selectCaptionTrack,fetchCaptionTrack} from "./worker.mjs";
const id="abcdefghijk", pl={languageCode:"pl",kind:"asr",baseUrl:"https://www.youtube.com/api/timedtext?v="+id}, manual={...pl,kind:undefined}, en={...pl,languageCode:"en"};
test("Polish default, manual before ASR, exact language",()=>{
 assert.equal(selectCaptionTrack([en,pl,manual]),manual);
 assert.equal(selectCaptionTrack([en,pl],"pl"),pl);
 assert.equal(selectCaptionTrack([en,pl],"en"),en);
 assert.equal(selectCaptionTrack([en,pl],"de"),null);
 assert.throws(()=>selectCaptionTrack([pl],"../pl"),/INVALID_LANGUAGE/);
});
test("timestamped Polish text from fixture",async()=>{
 const results=[new Response(JSON.stringify({captionTracks:[en,pl]})),new Response('<transcript><text start="0.5" dur="2">Zażółć &amp; gęślą</text></transcript>')];
 const r=await fetchCaptionTrack(id,"pl",async()=>results.shift());
 assert.equal(r.language,"pl");assert.equal(r.kind,"automatic");
 assert.deepEqual(r.segments,[{start:0.5,duration:2,text:"Zażółć & gęślą"}]);
});
test("denied or rate limited: no retry or fallback",async()=>{
 for(const status of [401,403,429]){let n=0;await assert.rejects(fetchCaptionTrack(id,"pl",async()=>{n++;return new Response("",{status})}),new RegExp("WATCH_HTTP_"+status));assert.equal(n,1)}
});
test("invalid upstream URL, video mismatch and absent language stop before caption request",async()=>{
 for(const [track,error] of [[{...pl,baseUrl:"https://example.test/api/timedtext?v="+id},"UNEXPECTED_TRACK_URL"],[{...pl,baseUrl:"https://www.youtube.com/api/timedtext?v=xxxxxxxxxxx"},"TRACK_VIDEO_MISMATCH"],[en,"LANGUAGE_UNAVAILABLE"]]){let n=0;await assert.rejects(fetchCaptionTrack(id,"pl",async()=>{n++;return new Response(JSON.stringify({captionTracks:[track]}))}),new RegExp(error));assert.equal(n,1)}
});
