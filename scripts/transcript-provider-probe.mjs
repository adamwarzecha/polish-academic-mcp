const ids=["qOUfdn-D-ig","EGaiXe_yITo","WKh5r_7cCz0","nhcAtFiN8ic","jNQXAC9IVRw"];
const url=id=>"https://www.youtube.com/watch?v="+id;
function inspect(v){
 const stack=[v], segments=[],texts=[],languages=new Set(),formats=new Set(),counts={};let steps=0;
 while(stack.length&&++steps<100000){
  const n=stack.pop();
  if(typeof n==="string"){if(/^\s*[\[{]/.test(n)){try{stack.push(JSON.parse(n));continue}catch{}}if(/^\s*WEBVTT/m.test(n)){formats.add("vtt");texts.push(n);counts.vttCues=(n.match(/-->/g)||[]).length}continue}
  if(!n||typeof n!=="object")continue;
  if(Array.isArray(n)){stack.push(...n);continue}
  for(const [k,x] of Object.entries(n)){
   if(/^(language|lang|languageCode|language_code)$/i.test(k)&&typeof x==="string"&&/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(x))languages.add(x);
   if(/^(trackKind|is_generated|isGenerated|source|caption_type|auto_generated)$/i.test(k)&&((typeof x==="string"&&/^(asr|standard|automatic|manual|youtube|native|generated)$/i.test(x))||typeof x==="boolean"))counts[k]=x;
   if(k==="text"&&typeof x==="string"&&typeof n.start==="number"&&typeof n.duration==="number")segments.push({start:n.start,duration:n.duration,length:x.length});
   if(k==="text"&&typeof x==="string"&&!n.start&&n.type!=="text"&&x.length>40)texts.push(x);
   if(typeof x==="object"||typeof x==="string")stack.push(x);
  }
 }
 return {languages:[...languages],formats:[...formats],segmentCount:segments.length,segmentTextChars:segments.reduce((s,n)=>s+n.length,0),timestamped:segments.length>0&&segments.every(n=>n.start>=0&&n.duration>=0),firstStart:segments.length?Math.min(...segments.map(x=>x.start)):null,lastEnd:segments.length?Math.max(...segments.map(x=>x.start+x.duration)):null,otherTextChars:texts.reduce((s,t)=>s+t.length,0),...counts};
}
async function request(u,init={}){
 const r=await fetch(u,{...init,redirect:"error",signal:AbortSignal.timeout(20000)});
 const body=await r.text();
 if(body.length>3000000)throw Error("response too large");
 let value=null;
 try{value=JSON.parse(body)}catch{if(r.headers.get("content-type")?.includes("text/event-stream")){for(const l of body.split("\n"))if(l.startsWith("data:"))try{value=JSON.parse(l.slice(5))}catch{}}}
 return {status:r.status,headers:r.headers,value,bodyBytes:Buffer.byteLength(body)};
}
function log(x){console.log("PROBE "+JSON.stringify(x))}
for(const id of ids){
 try{
  const u=new URL("https://api.freetranscriptapi.com/v1/transcript");
  u.searchParams.set("video_url",url(id));u.searchParams.set("lang",id===ids[4]?"en":"pl");u.searchParams.set("format","json");
  const a=await request(u);
  log({provider:"FreeTranscriptAPI",id,http:a.status,bodyBytes:a.bodyBytes,keys:Object.keys(a.value??{}),...inspect(a.value)});
  if(a.status===429||a.status===402)break;
 }catch(e){log({provider:"FreeTranscriptAPI",id,error:e.name,cause:e.cause?.code??null})}
}
let session,protocol="2025-03-26",seq=0;
async function rpc(method,params,notify=false){
 const h={"Content-Type":"application/json","Accept":"application/json, text/event-stream","MCP-Protocol-Version":protocol};
 if(session)h["Mcp-Session-Id"]=session;
 const a=await request("https://cleantranscript.com/mcp",{method:"POST",headers:h,body:JSON.stringify({jsonrpc:"2.0",...(notify?{}:{id:++seq}),method,params})});
 session=a.headers.get("mcp-session-id")??session;
 return a;
}
try{
 const init=await rpc("initialize",{protocolVersion:protocol,capabilities:{},clientInfo:{name:"pamcp-provider-probe",version:"0.1.0"}});
 log({provider:"CleanTranscript",phase:"initialize",http:init.status,protocol:init.value?.result?.protocolVersion??null,rpcError:init.value?.error?.code??null});
 if(init.status>=300||!init.value?.result)throw Error("initialize failed");
 protocol=init.value.result.protocolVersion??protocol;
 await rpc("notifications/initialized",{},true);
 const list=await rpc("tools/list",{});
 const names=list.value?.result?.tools?.map(t=>t.name)??[];
 log({provider:"CleanTranscript",phase:"tools/list",http:list.status,names});
 if(!names.includes("get_youtube_transcript"))throw Error("expected tool missing");
 for(const id of ids){
  try{
   const a=await rpc("tools/call",{name:"get_youtube_transcript",arguments:{url:url(id),format:"vtt",include_timestamps:true,max_chars:32000,page:1}});
   const result=a.value?.result;
   log({provider:"CleanTranscript",id,http:a.status,bodyBytes:a.bodyBytes,rpcError:a.value?.error?.code??null,isError:result?.isError??null,...inspect(result)});
   if(a.status===429||a.status===402)break;
  }catch(e){log({provider:"CleanTranscript",id,error:e.name,cause:e.cause?.code??null})}
 }
}catch(e){log({provider:"CleanTranscript",phase:"setup",error:e.name,cause:e.cause?.code??null})}
