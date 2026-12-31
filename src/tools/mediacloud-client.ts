/** Media Cloud v4. Public-news discovery: no expanded/full-text, no caching or retries. */
type Params = Record<string, string | number | undefined>;
const allowed = {
  "sources/collections/": ["name","platform","limit","offset"],
  "sources/sources/": ["name","platform","collection_id","limit","offset"],
  "search/story-list": ["q","start","end","platform","ss","cs","pagination_token","page_size"],
  "search/total-count": ["q","start","end","platform","ss","cs"],
} as const;
type Endpoint=keyof typeof allowed;
type JsonObject=Record<string,unknown>;
function object(value:unknown):JsonObject{
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Media Cloud: nieprawidłowy schemat odpowiedzi.");
  return value as JsonObject;
}
function pick(value:unknown,keys:readonly string[]):JsonObject{
  const v=object(value); return Object.fromEntries(keys.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]]));
}
export async function mediaCloudRequest(key:string|undefined,endpoint:Endpoint,params:Params,fetcher:typeof fetch=fetch){
  if(!key?.trim())throw new Error("Media Cloud: brak sekretu MEDIACLOUD_API_KEY.");
  if(!Object.hasOwn(allowed,endpoint))throw new Error("Media Cloud: niedozwolona operacja.");
  const url=new URL("https://search.mediacloud.org/api/"+endpoint);
  for(const [k,v] of Object.entries(params)){
    if(!(allowed[endpoint] as readonly string[]).includes(k))throw new Error("Media Cloud: niedozwolony parametr.");
    if(v!==undefined)url.searchParams.set(k,String(v));
  }
  let response:Response;
  try{
    response=await fetcher(url.href,{method:"GET",headers:{Authorization:"Token "+key.trim(),Accept:"application/json"},signal:AbortSignal.timeout(55000),redirect:"error",cache:"no-store"});
  }catch{throw new Error("Media Cloud: błąd transportu lub timeout (bez ponowienia).");}
  if(!response.ok){
    const retry=response.headers.get("Retry-After");
    const safeRetry=retry&&/^\d{1,10}$/.test(retry)?" Retry-After: "+retry+" s.":"";
    throw new Error("Media Cloud: HTTP "+response.status+"."+safeRetry);
  }
  let body:JsonObject;
  try{body=object(await response.json());}catch{throw new Error("Media Cloud: nieprawidłowa odpowiedź JSON.");}
  const provenance={provider:"Media Cloud",source_url:url.href,retrieved_at:new Date().toISOString()};
  if(endpoint==="search/story-list"){
    if(!Array.isArray(body.stories))throw new Error("Media Cloud: brak listy artykułów.");
    if(body.pagination_token!==null&&typeof body.pagination_token!=="string")throw new Error("Media Cloud: brak poprawnego kursora paginacji.");
    const stories=body.stories.map(s=>pick(s,["id","title","url","language","media_name","media_url","publish_date","indexed_date"]));
    return {...provenance,stories,returned:stories.length,next_pagination_token:body.pagination_token,note:"Indeks wyszukiwania. Brak pełnego tekstu; daty i kompletność wymagają sprawdzenia."};
  }
  if(endpoint==="search/total-count"){
    const count=pick(body.count,["relevant","total"]);
    if(typeof count.relevant!=="number"||typeof count.total!=="number")throw new Error("Media Cloud: brak poprawnego bilansu.");
    return {...provenance,count,note:"Liczba rekordów w indeksie w podanym zakresie, nie wszystkich publikacji."};
  }
  if(!Array.isArray(body.results))throw new Error("Media Cloud: brak listy katalogowej.");
  const fields=endpoint==="sources/collections/"?["id","name","platform","public","featured","managed","monitored"]:["id","name","platform","label","homepage","media_type","pub_state","pub_country","primary_language"];
  const results=body.results.map(s=>pick(s,fields));
  const offset=Number(params.offset??0);
  return {...provenance,count:typeof body.count==="number"?body.count:null,results,next_offset:typeof body.next==="string"&&body.next.length>0&&results.length>0?offset+results.length:null};
}
