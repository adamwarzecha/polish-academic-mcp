/** Official YouTube Data API v3. Read-only; no cache or retries. */
const endpointParams = {
  "search": [
    "part",
    "type",
    "q",
    "maxResults",
    "pageToken",
    "relevanceLanguage",
    "publishedAfter",
    "publishedBefore",
    "order",
    "channelId",
    "regionCode"
  ],
  "videos": [
    "part",
    "id"
  ],
  "channels": [
    "part",
    "id"
  ],
  "commentThreads": [
    "part",
    "videoId",
    "maxResults",
    "pageToken",
    "textFormat",
    "order"
  ],
  "captions": ["part", "videoId"],
  "comments": [
    "part",
    "parentId",
    "maxResults",
    "pageToken",
    "textFormat"
  ]
} as const;
const fields = {
  "search": "nextPageToken,prevPageToken,pageInfo,items(id,snippet(publishedAt,channelId,channelTitle,title,description,liveBroadcastContent))",
  "videos": "pageInfo,items(id,snippet(publishedAt,channelId,channelTitle,title,description,tags,categoryId,defaultLanguage,defaultAudioLanguage),contentDetails(duration,caption,definition),statistics(viewCount,likeCount,commentCount),status(privacyStatus,license))",
  "channels": "pageInfo,items(id,snippet(title,description,publishedAt,customUrl,country,defaultLanguage),statistics(viewCount,subscriberCount,hiddenSubscriberCount,videoCount))",
  "commentThreads": "nextPageToken,pageInfo,items(id,snippet(videoId,totalReplyCount,topLevelComment(id,snippet(videoId,textDisplay,textOriginal,publishedAt,updatedAt,likeCount))))",
  "captions": "items(id,snippet(videoId,language,name,trackKind,lastUpdated,isDraft,status,isAutoSynced))",
  "comments": "nextPageToken,pageInfo,items(id,snippet(videoId,parentId,textDisplay,textOriginal,publishedAt,updatedAt,likeCount))"
} as const;
const safeReasons = ["captionNotFound","insufficientPermissions","authError","UNAUTHENTICATED","PERMISSION_DENIED","INVALID_ARGUMENT","commentsDisabled","quotaExceeded","dailyLimitExceeded","rateLimitExceeded","forbidden","videoNotFound","channelNotFound","commentNotFound","processingFailure","invalidPageToken","invalidSearchFilter","keyInvalid","accessNotConfigured","API_KEY_INVALID","API_KEY_SERVICE_BLOCKED","SERVICE_DISABLED","RESOURCE_EXHAUSTED"];
export type YoutubeEndpoint = keyof typeof endpointParams;
export type YoutubeParams = Record<string, string | number | undefined>;
export async function youtubePage(apiKey: string | undefined, endpoint: YoutubeEndpoint, params: YoutubeParams, fetcher: typeof fetch = fetch){
  if(typeof apiKey!=="string"||!apiKey.trim()) throw new Error("YouTube: brak sekretu YOUTUBE_API_KEY.");
  if(!Object.prototype.hasOwnProperty.call(endpointParams,endpoint)) throw new Error("YouTube: niedozwolona operacja.");
  const pairs: string[]=[];
  for(const [name,value] of Object.entries(params)){
    if(!(endpointParams[endpoint] as readonly string[]).includes(name)) throw new Error("YouTube: niedozwolony parametr.");
    if(value!==undefined) pairs.push(encodeURIComponent(name)+"="+encodeURIComponent(String(value)));
  }
  pairs.push("fields="+encodeURIComponent(fields[endpoint]));
  const url="https://youtube.googleapis.com/youtube/v3/"+endpoint+"?"+pairs.join("&");
  let response: Response;
  try { response=await fetcher(url,{method:"GET",headers:{"X-Goog-Api-Key":apiKey.trim(),Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)}); }
  catch { throw new Error("YouTube: błąd transportu (bez ponowienia)."); }
  type YoutubeResponse = { error?: {errors?: Array<{reason?: unknown}>; status?: unknown}; items?: unknown[]; nextPageToken?: unknown; prevPageToken?: unknown; pageInfo?: unknown };
  let body: YoutubeResponse | null;
  try { body=await response.json() as YoutubeResponse | null; }
  catch { throw new Error("YouTube: odpowiedź nie jest JSON (HTTP "+response.status+")."); }
  if(!response.ok){
    const reason=body?.error?.errors?.[0]?.reason ?? body?.error?.status;
    const label=typeof reason==="string"&&safeReasons.includes(reason)?" "+reason:"";
    throw new Error("YouTube: HTTP "+response.status+label+".");
  }
  if(!body||!Array.isArray(body.items)) throw new Error("YouTube: nieprawidłowy schemat odpowiedzi.");
  return {source_url:url,retrieved_at:new Date().toISOString(),items:body.items,nextPageToken:typeof body.nextPageToken==="string"?body.nextPageToken:undefined,prevPageToken:typeof body.prevPageToken==="string"?body.prevPageToken:undefined,pageInfo:body.pageInfo};
}
