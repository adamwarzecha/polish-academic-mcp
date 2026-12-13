// Bounded comparison; only public film IDs and nontextual three-word fingerprints in logs.
const ids=["qOUfdn-D-ig","EGaiXe_yITo","WKh5r_7cCz0","nhcAtFiN8ic"];
function tokens(s){return s.normalize("NFC").toLowerCase().replace(/\d{2}:\d{2}:\d{2}[.,]\d{3}\s*[–—-]+\s*\d{2}:\d{2}:\d{2}[.,]\d{3}/g," ").match(/[\p{L}\p{N}]+/gu)||[]}
function hash(s){let h=14695981039346656037n;for(let i=0;i<s.length;i++){h^=BigInt(s.charCodeAt(i));h=BigInt.asUintN(64,h*1099511628211n)}return h.toString(16).padStart(16,"0")}
function fingerprints(t){return t.slice(0,-2).map((_,i)=>hash(t.slice(i,i+3).join(" ")))}
for(const id of ids){
 try{
 const u=new URL("https://api.freetranscriptapi.com/v1/transcript");
 u.searchParams.set("video_url","https://www.youtube.com/watch?v="+id);u.searchParams.set("lang","pl");u.searchParams.set("format","json");
 const r=await fetch(u,{redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!r.ok){console.log("COMPARE "+JSON.stringify({id,http:r.status}));continue}
 const j=await r.json();if(!Array.isArray(j.transcript)||!j.transcript.length||j.transcript.some(x=>typeof x.text!=="string"||!Number.isFinite(x.start)||!Number.isFinite(x.duration)))throw Error("schema");
 const sorted=[...j.transcript].sort((a,b)=>a.start-b.start);
 const t=tokens(sorted.map(x=>x.text).join(" "));
 if(t.length>20000)throw Error("limit");
 const f=fingerprints(t);
 console.log("COMPARE "+JSON.stringify({id,http:r.status,language:j.language,words:t.length,segments:sorted.length,start:sorted[0].start,end:Math.max(...sorted.map(x=>x.start+x.duration)),fingerprints:f}));
 }catch(e){console.log("COMPARE "+JSON.stringify({id,error:e.name,cause:e.cause?.code??null}))}
}
