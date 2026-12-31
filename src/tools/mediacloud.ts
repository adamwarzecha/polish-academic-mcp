import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { InputError,readTool } from "./shared.js";
import { mediaCloudRequest } from "./mediacloud-client.js";
const scope={
  query:z.string().trim().min(1).max(1000).describe("Dokładne zapytanie Media Cloud, obsługuje m.in. frazy w cudzysłowie oraz AND, OR, NOT."),
  from:z.iso.date().describe("Data początkowa wyszukiwania w formacie RRRR-MM-DD."),
  to:z.iso.date().describe("Data końcowa wyszukiwania w formacie RRRR-MM-DD."),
  collection_ids:z.array(z.number().int().positive()).min(1).max(30).optional().describe("Identyfikatory kolekcji z mediacloud_collections."),
  source_ids:z.array(z.number().int().positive()).min(1).max(30).optional().describe("Identyfikatory źródeł z mediacloud_sources."),
};
type Scope=z.infer<z.ZodObject<typeof scope>>;
function searchParams(a:Scope){
  if(a.from>a.to)throw new InputError("Media Cloud: nieprawidłowy zakres dat.");
  if(!a.collection_ids?.length&&!a.source_ids?.length)throw new InputError("Media Cloud: wskaż kolekcję lub źródło z katalogu, nie odpytuj całego świata.");
  return {q:a.query,start:a.from,end:a.to,platform:"onlinenews-mediacloud",cs:a.collection_ids?.join(","),ss:a.source_ids?.join(",")};
}
const directory={
  query:z.string().trim().min(1).max(200).describe("Nazwa wyszukiwanej kolekcji lub źródła, np. Poland albo PAP."),
  limit:z.number().int().min(1).max(50).default(10).describe("Liczba rekordów katalogowych na stronie."),
  offset:z.number().int().min(0).default(0).describe("Przesunięcie następnej strony katalogu."),
};
export function registerMediaCloudTools(server:McpServer,env:{MEDIACLOUD_API_KEY?:string}):void{
  const key=env.MEDIACLOUD_API_KEY;
  readTool(server,"mediacloud_collections","Znajdź w Media Cloud kolekcje prasy, np. Poland, i identyfikatory do wyszukiwania historycznego.",directory,a=>mediaCloudRequest(key,"sources/collections/",{name:a.query,platform:"online_news",limit:a.limit,offset:a.offset}));
  readTool(server,"mediacloud_sources","Znajdź wydawców w katalogu Media Cloud według nazwy, opcjonalnie w konkretnej kolekcji.",{...directory,collection_id:z.number().int().positive().optional().describe("Identyfikator kolekcji z katalogu.")},a=>mediaCloudRequest(key,"sources/sources/",{name:a.query,platform:"online_news",collection_id:a.collection_id,limit:a.limit,offset:a.offset}));
  readTool(server,"mediacloud_search","Wyszukaj historyczne publikacje prasowe w wybranych zbiorach i datach. Zwraca tytuły, adresy i metadane; nie udostępnia pełnych tekstów. Kontynuuj kursorem przy identycznym zapytaniu.",{
    ...scope,
    limit:z.number().int().min(1).max(50).default(10).describe("Liczba artykułów na jednej stronie."),
    pagination_token:z.string().min(1).max(16384).optional().describe("Kursor zwrócony przez poprzednie zapytanie, zachowaj parametry."),
  },a=>mediaCloudRequest(key,"search/story-list",{...searchParams(a),page_size:a.limit,pagination_token:a.pagination_token}));
  readTool(server,"mediacloud_count","Policz rekordy spełniające zapytanie i wszystkie rekordy wybranego zbioru w danym okresie. Wynik dotyczy indeksu Media Cloud, nie kompletnej populacji prasy.",scope,a=>mediaCloudRequest(key,"search/total-count",searchParams(a)));
}
