// Diagnostic only. No caption retrieval, authentication changes or retries.
const ids = new Set(["qOUfdn-D-ig","jNQXAC9IVRw"]);
function balancedObject(text, offset){
  if(text[offset]!=="{")return null;
  let depth=0,quoted=false,escaped=false;
  for(let i=offset;i<text.length;i++){
    const c=text[i];
    if(quoted){if(escaped)escaped=false;else if(c==="\\")escaped=true;else if(c==='"')quoted=false;continue;}
    if(c==='"'){quoted=true;continue;}
    if(c==="{")depth++;
    if(c==="}"&&--depth===0){try{return JSON.parse(text.slice(offset,i+1));}catch{return null;}}
  }
  return null;
}
function classifyReason(r){
  if(typeof r!=="string")return null;
  if(/sign in|log in|zaloguj|not a bot|confirm.*bot|robot/i.test(r))return "LOGIN_OR_BOT_CHECK";
  if(/age|wiek/i.test(r))return "POSSIBLE_AGE_RESTRICTION";
  if(/unavailable|niedostęp/i.test(r))return "UNAVAILABLE";
  return "OTHER_REASON";
}
export function diagnose(html,id){
  const literal=html.includes('"captionTracks"');
  const old=html.match(/"captionTracks":\s*(\[.*?\])/);
  let oldJson=null;
  if(old){try{oldJson=Array.isArray(JSON.parse(old[1]));}catch{oldJson=false;}}
  const assignments=[...html.matchAll(/(?:\bytInitialPlayerResponse|window\["ytInitialPlayerResponse"\])\s*=\s*(?=\{)/g)];
  const player=assignments.map(m=>balancedObject(html,m.index+m[0].length)).find(Boolean);
  const tracks=player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  return {htmlChars:html.length,markers:{playerResponse:html.includes("ytInitialPlayerResponse"),captionTracks:html.includes("captionTracks"),literalCaptionTracks:literal,renderer:html.includes("playerCaptionsTracklistRenderer"),consentForm:/<form[^>]+(?:consent\.youtube\.com|consent\.google\.com)/i.test(html),captchaForm:/<form[^>]+(?:captcha|sorry\/index)/i.test(html)},assignmentCount:assignments.length,parsedPlayer:!!player,oldRegexMatch:!!old,oldRegexJsonArray:oldJson,playabilityStatus:typeof player?.playabilityStatus?.status==="string"?player.playabilityStatus.status.slice(0,40):null,reasonCategory:classifyReason(player?.playabilityStatus?.reason),videoIdMatches:player?.videoDetails?.videoId?player.videoDetails.videoId===id:null,hasCaptionsObject:!!player?.captions,trackCount:Array.isArray(tracks)?tracks.length:null};
}
export default {async fetch(request){
  const u=new URL(request.url);const id=u.searchParams.get("id");
  if(request.method!=="GET"||u.pathname!=="/diagnose-html"||!ids.has(id))return new Response("Not found",{status:404});
  try{
    const r=await fetch("https://www.youtube.com/watch?v="+id,{method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
    const result={id,http:r.status,contentType:r.headers.get("content-type")};
    if(r.ok)Object.assign(result,diagnose(await r.text(),id));
    return Response.json(result,{headers:{"Cache-Control":"no-store"}});
  }catch(e){return Response.json({id,error:e.name},{headers:{"Cache-Control":"no-store"}});}
}};
