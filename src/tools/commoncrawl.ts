import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { InputError,readTool } from "./shared.js";
import { extractCompactHtml } from "../extract.js";

// One public index request per call, no automatic retries, fan-out or arbitrary remote hosts.
const origin="https://index.commoncrawl.org";
const indexPattern=/^CC-MAIN-\d{4}-\d{2}$/;
const stamp=/^\d{14}$/;
const maxBytes=512*1024;
async function request(path:string,fetcher:typeof fetch=fetch){
  const url=origin+path;
  let response:Response;
  try{response=await fetcher(url,{headers:{"User-Agent":"PAMCP-academic-research/1.0 (+https://github.com/adamwarzecha/polish-academic-mcp)",Accept:"application/json, application/x-ndjson"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(25000)});}catch{throw new Error("Common Crawl: błąd transportu lub timeout; bez ponowienia.");}
  if(!response.ok){
    const retry=response.headers.get("Retry-After");
    const wait=retry&&/^\d{1,10}$/.test(retry)?` Retry-After: ${retry} s.`:"";
    if(response.status===404&&path.includes("-index?")){
      const reader=response.body?.getReader();let body="";if(reader){try{const chunk=await reader.read();body=new TextDecoder().decode(chunk.value?.slice(0,4096));await reader.cancel();}finally{reader.releaseLock();}}
      if(/no captures|no records|no matching|not found for/i.test(body))return {url,body:"",notFound:true};
      throw new Error("Common Crawl: HTTP 404; brak potwierdzenia pustego wyniku.");
    }
    await response.body?.cancel();
    throw new Error(`Common Crawl: HTTP ${response.status}.${wait} Nie ponawiaj automatycznie.`);
  }
  const size=Number(response.headers.get("Content-Length")??0);
  if(size>maxBytes){await response.body?.cancel();throw new Error("Common Crawl: odpowiedź zbyt duża; zawęź daty.");}
  if(!response.body)throw new Error("Common Crawl: brak odpowiedzi.");
  const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0,body="";
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel();throw new Error("Common Crawl: odpowiedź zbyt duża; zawęź daty.");}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
  return {url,body,notFound:false};
}
function pick(value:unknown,keys:readonly string[]){
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Common Crawl: nieprawidłowy rekord indeksu.");
  const row=value as Record<string,unknown>;
  return Object.fromEntries(keys.filter(k=>typeof row[k]==="string").map(k=>[k,row[k]])) as Record<string,string>;
}
export async function listCrawlIndexes(limit:number,offset:number,fetcher:typeof fetch=fetch){
  const r=await request("/collinfo.json",fetcher);let data:unknown;
  try{data=JSON.parse(r.body);}catch{throw new Error("Common Crawl: nieprawidłowa lista indeksów.");}
  if(!Array.isArray(data))throw new Error("Common Crawl: nieprawidłowa lista indeksów.");
  const rows=data.map(x=>pick(x,["id","name","from","to"])).filter(x=>indexPattern.test(x.id??""));
  return {provider:"Common Crawl",source_url:r.url,retrieved_at:new Date().toISOString(),total:rows.length,indexes:rows.slice(offset,offset+limit),next_offset:offset+limit<rows.length?offset+limit:null};
}
export async function lookupCrawl(index:string,query:string,from:string|undefined,to:string|undefined,limit:number,fetcher:typeof fetch=fetch){
  if(!indexPattern.test(index))throw new InputError("Common Crawl: wybierz indeks CC-MAIN-RRRR-NN.");
  let target:URL;try{target=new URL(query);}catch{throw new InputError("Common Crawl: podaj pełny publiczny URL (nie słowa kluczowe).");}
  if(!["http:","https:"].includes(target.protocol)||target.username||target.password||target.hash||query.includes("*")||!target.hostname.includes(".")||/^(?:\d+\.|\[)|\.(?:local|internal|localhost)$/i.test(target.hostname))throw new InputError("Common Crawl: wyłącznie dokładny publiczny adres HTTP(S), bez wildcardów, danych logowania lub fragmentu.");
  if((from&&!stamp.test(from))||(to&&!stamp.test(to))||(from&&to&&from>to))throw new InputError("Common Crawl: nieprawidłowy zakres dat pozyskania (RRRRMMDDggmmss).");
  const q=new URLSearchParams({url:query,output:"json",matchType:"exact"});if(from)q.set("from",from);if(to)q.set("to",to);
  const r=await request(`/${index}-index?${q}`,fetcher);
  const rows=r.body.trim()?r.body.trim().split(/\r?\n/).map(line=>pick(JSON.parse(line),["urlkey","timestamp","url","mime","mime-detected","status","digest","length","offset","filename","languages","encoding"])):[];
  const captures=rows.slice(0,limit).map(row=>{
    const valid=/^crawl-data\/CC-MAIN-\d{4}-\d{2}\/segments\/[\d.]+\/warc\/[A-Za-z0-9._-]+\.warc\.gz$/.test(row.filename??"")&&/^\d+$/.test(row.offset??"")&&/^\d+$/.test(row.length??"")&&Number.isSafeInteger(Number(row.offset))&&Number.isSafeInteger(Number(row.length))&&Number(row.length)>0&&Number.isSafeInteger(Number(row.offset)+Number(row.length)-1);
    return {...row,...(valid?{archive_url:`https://data.commoncrawl.org/${row.filename}`,range:`bytes=${row.offset}-${Number(row.offset)+Number(row.length)-1}`}:{})};
  });
  return {provider:"Common Crawl",source_url:r.url,retrieved_at:new Date().toISOString(),index,requested_url:query,captures,provider_rows:rows.length,returned:captures.length,truncated:rows.length>limit,note:"Data timestamp to czas pozyskania, nie data publikacji. Jest to indeks URL, nie wyszukiwarka pełnotekstowa; brak rekordu nie dowodzi braku strony. WARC: odrębna akwizycja po kontroli praw/dostępu; nie automatyzuj ponowień."};
}
// Only a single bounded WARC range, never a full archive or live publisher fetch.
const filenamePattern=/^crawl-data\/CC-MAIN-\d{4}-\d{2}\/segments\/[\d.]+\/warc\/[A-Za-z0-9._-]+\.warc\.gz$/;
async function boundedBytes(stream:ReadableStream<Uint8Array>,maximum:number){
  const reader=stream.getReader();const chunks:Uint8Array[]=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>maximum){await reader.cancel();throw new Error("Common Crawl: przekroczono limit rozmiaru rekordu.");}chunks.push(value);}}finally{reader.releaseLock();}
  const out=new Uint8Array(total);let pos=0;for(const c of chunks){out.set(c,pos);pos+=c.byteLength;}return out;
}
function headers(bytes:Uint8Array){
  let end=-1;for(let i=0;i<Math.min(bytes.length-3,32768);i++){if(bytes[i]===13&&bytes[i+1]===10&&bytes[i+2]===13&&bytes[i+3]===10){end=i;break;}}
  if(end<0)throw new Error("Common Crawl: niepoprawne nagłówki rekordu.");
  const lines=new TextDecoder().decode(bytes.subarray(0,end)).split("\r\n");const first=lines.shift()??"";const values:Record<string,string>={};
  for(const l of lines){const p=l.indexOf(":");if(p>0)values[l.slice(0,p).toLowerCase()]=l.slice(p+1).trim();}
  return {first,values,body:bytes.subarray(end+4)};
}
export async function fetchCrawlCapture(a:{query:string,filename:string,offset:number,length:number,timestamp:string,public_access_confirmed:boolean},fetcher:typeof fetch=fetch){
  if(!a.public_access_confirmed)throw new InputError("Common Crawl: odczyt treści wyłącznie po potwierdzeniu publicznego i dozwolonego dostępu; nie obchodź paywalli.");
  if(!filenamePattern.test(a.filename)||!Number.isSafeInteger(a.offset)||a.offset<0||!Number.isSafeInteger(a.length)||a.length<1||a.length>256*1024||!Number.isSafeInteger(a.offset+a.length-1)||!stamp.test(a.timestamp))throw new InputError("Common Crawl: nieprawidłowy wskaźnik WARC lub rekord przekracza 256 KiB.");
  const archive_url="https://data.commoncrawl.org/"+a.filename,range=`bytes=${a.offset}-${a.offset+a.length-1}`;
  const r=await fetcher(archive_url,{headers:{Range:range,"User-Agent":"PAMCP-academic-research/1.0 (+https://github.com/adamwarzecha/polish-academic-mcp)"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(25000)});
  if(r.status!==206||!r.body||!r.headers.get("Content-Range")?.startsWith(`bytes ${a.offset}-${a.offset+a.length-1}/`)){await r.body?.cancel();throw new Error(`Common Crawl: HTTP ${r.status}; brak dokładnego zakresu 206. Nie ponawiaj automatycznie.`);}
  const compressed=await boundedBytes(r.body,a.length);if(compressed.length!==a.length)throw new Error("Common Crawl: niepełny zakres WARC.");
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",compressed)),b=>b.toString(16).padStart(2,"0")).join("");
  const expanded=await boundedBytes(new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip")),1024*1024);
  const warc=headers(expanded);const v=warc.values;const n=Number(v["content-length"]);const date=v["warc-date"]??"";
  if(!warc.first.startsWith("WARC/")||v["warc-type"]!=="response"||v["warc-target-uri"]!==a.query||date.replace(/[^0-9]/g,"").slice(0,14)!==a.timestamp||!Number.isSafeInteger(n)||n<1||n>warc.body.length||v["warc-truncated"])throw new Error("Common Crawl: niezgodność, niepełny zapis lub inny typ WARC.");
  const http=headers(warc.body.subarray(0,n)), h=http.values;
  if(!/^HTTP\/\d(?:\.\d)? 200(?: |$)/.test(http.first)||h["transfer-encoding"]||h["content-encoding"]&&h["content-encoding"]!=="identity")throw new Error("Common Crawl: nieobsługiwany lub niepełny zapis odpowiedzi HTTP.");
  const type=h["content-type"]??"";if(!/^(?:text\/html|text\/plain)(?:;|$)/i.test(type))throw new Error("Common Crawl: obsługiwany wyłącznie tekst HTML/plain.");
  const charset=/charset=["']?([^;"'\s]+)/i.exec(type)?.[1]??"utf-8";if(!/^(utf-8|utf8|windows-1250|iso-8859-2)$/i.test(charset))throw new Error("Common Crawl: nieobsługiwane kodowanie.");
  const raw=new TextDecoder(charset).decode(http.body);const text=/^text\/html/i.test(type)?extractCompactHtml(raw):raw;
  return {provider:"Common Crawl",archive_url,range,source_url:a.query,capture_date:date,retrieved_at:new Date().toISOString(),compressed_sha256:sha256,content_type:type,text:text.slice(0,12000),text_chars:text.length,truncated:text.length>12000,status:"ARCHIVE_TEXT_UNVERIFIED",note:"Tekst archiwalnego dokumentu, a nie zweryfikowany pełny korpus artykułu. Może zawierać nawigację, komunikat dostępu lub niepełną treść. Zweryfikuj prawa, tożsamość i granice tekstu przed importem."};
}
export function registerCommonCrawlTools(server:McpServer):void{
  readTool(server,"commoncrawl_indexes","Pobierz katalog indeksów archiwum Common Crawl i wybierz konkretną kolekcję z datami.",{limit:z.number().int().min(1).max(50).default(10).describe("Liczba indeksów."),offset:z.number().int().min(0).max(1000).default(0).describe("Przesunięcie listy.")},a=>listCrawlIndexes(a.limit,a.offset));
  readTool(server,"commoncrawl_lookup","Odszukaj kopie dokładnego publicznego URL w jednym indeksie Common Crawl. Zwraca czas pozyskania i wskaźniki WARC (zakres bajtów), bez treści. Nie jest wyszukiwaniem słów kluczowych. Nie ponawiaj automatycznie ani równolegle.",{query:z.string().min(1).max(4096).describe("Dokładny publiczny adres URL bez wildcardów."),index:z.string().regex(indexPattern).describe("Identyfikator kolekcji z commoncrawl_indexes."),from:z.string().regex(stamp).optional().describe("Początek przedziału czasu pozyskania w UTC, RRRRMMDDggmmss."),to:z.string().regex(stamp).optional().describe("Koniec przedziału czasu pozyskania w UTC, RRRRMMDDggmmss."),limit:z.number().int().min(1).max(50).default(10).describe("Maksymalna liczba zwróconych kopii.")},a=>lookupCrawl(a.index,a.query,a.from,a.to,a.limit));
  readTool(server,"commoncrawl_capture","Odczytaj pojedynczy ograniczony rekord WARC po wyniku commoncrawl_lookup, tylko przy potwierdzonym legalnym publicznym dostępie. Zachowuje źródło, datę, hash i niezweryfikowany tekst. Bez obchodzenia ograniczeń i automatycznych ponowień.",{
    query:z.url({protocol:/^https?$/}).max(4096).describe("Dokładny URL z rekordu indeksu."),filename:z.string().regex(filenamePattern).describe("Nazwa WARC z rekordu indeksu."),offset:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).describe("Przesunięcie bajtowe z indeksu."),length:z.number().int().min(1).max(262144).describe("Długość rekordu z indeksu, maksymalnie 256 KiB."),timestamp:z.string().regex(stamp).describe("Czas pozyskania z indeksu."),public_access_confirmed:z.literal(true).describe("Potwierdzono uprawnienie do odczytu publicznej kopii; nie służy do obejścia paywalla ani innych blokad.")
  },a=>fetchCrawlCapture(a));
}
