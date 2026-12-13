// Adapted from jamesflores/youtube-subtitles-worker, src/index.js blob c8938931ee6035cf59b8e3beafecf8c94babcbcf.
// Copyright (c) 2024 James Flores; MIT, see LICENSE.upstream.
// Research pilot: no fallback clients, cookies, proxies, or access-control bypass.
// Not registered in the production MCP.
export function selectCaptionTrack(tracks, lang="pl") {
  if(typeof lang!=="string"||! /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(lang)||lang.length>35) throw new Error("INVALID_LANGUAGE");
  const matches=tracks.filter(t=>typeof t.languageCode==="string"&&t.languageCode.toLowerCase()===lang.toLowerCase());
  return matches.find(t=>t.kind!=="asr")??matches[0]??null;
}
export async function fetchCaptionTrack(videoId,lang="pl",fetcher=fetch){
  if(!/^[A-Za-z0-9_-]{11}$/.test(videoId))throw new Error("INVALID_VIDEO_ID");
  selectCaptionTrack([],lang);
  const options={method:"GET",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)};
  const response=await fetcher("https://www.youtube.com/watch?v="+videoId,options);
  if(!response.ok)throw new Error("WATCH_HTTP_"+response.status);
  const html=await response.text();
  const match=html.match(/"captionTracks":\s*(\[.*?\])/);
  if(!match)throw new Error("NO_PUBLIC_TRACK_LIST");
  const tracks=JSON.parse(match[1]);
  if(!Array.isArray(tracks))throw new Error("INVALID_TRACK_LIST");
  const track=selectCaptionTrack(tracks,lang);
  if(!track)throw new Error("LANGUAGE_UNAVAILABLE");
  const u=new URL(track.baseUrl);
  if(u.protocol!=="https:"||!["www.youtube.com","youtube.com"].includes(u.hostname)||u.pathname!=="/api/timedtext"||u.username||u.password||u.port)throw new Error("UNEXPECTED_TRACK_URL");
  if(u.searchParams.get("v")!==videoId)throw new Error("TRACK_VIDEO_MISMATCH");
  const captionResponse=await fetcher(u.toString(),options);
  if(!captionResponse.ok)throw new Error("CAPTION_HTTP_"+captionResponse.status);
  const raw=await captionResponse.text();
  const segments=parseCaptions(raw);
  if(!segments.length)throw new Error("EMPTY_OR_UNSUPPORTED_CAPTIONS");
  return {videoId,language:track.languageCode,kind:track.kind==="asr"?"automatic":"standard",retrievedAt:new Date().toISOString(),sourceUrl:"https://www.youtube.com/watch?v="+videoId,rawFormat:"xml",raw,segments};
}
function parseCaptions(captionTrack) {
	const regex = /<text start="([\d.]+)" dur="([\d.]+)".*?>(.*?)<\/text>/g
	const captions = []
	let match
  
	while ((match = regex.exec(captionTrack)) !== null) {
	  captions.push({
		start: parseFloat(match[1]),
		duration: parseFloat(match[2]),
		text: decodeHTMLEntities(match[3])
	  })
	}
  
	return captions
  }
  
  function decodeHTMLEntities(text) {
	return text.replace(/&amp;/g, '&')
			   .replace(/&lt;/g, '<')
			   .replace(/&gt;/g, '>')
			   .replace(/&quot;/g, '"')
			   .replace(/&#39;/g, "'")
  }
export {parseCaptions};
