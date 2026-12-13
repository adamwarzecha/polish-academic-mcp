/** Public YouTube metadata, discussion and caption-track catalogue. */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readTool, InputError } from "./shared.js";
import { youtubePage, type YoutubeEndpoint, type YoutubeParams } from "./youtube-client.js";

const videoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/).describe("Identyfikator filmu YouTube (11 znaków), nie URL.");
const channelId = z.string().regex(/^UC[A-Za-z0-9_-]{22}$/).describe("Identyfikator kanału YouTube (UC...).");
const token = z.string().min(1).max(2048).optional().describe("Token kolejnej strony zwrócony przez poprzednie zapytanie.");
const pageSize = z.number().int().min(1).max(50).default(10).describe("Liczba rekordów w jednej stronie odpowiedzi (1–50).");
const commentId = z.string().regex(/^[A-Za-z0-9_.-]{1,256}$/).describe("Identyfikator komentarza głównego z poprzedniego odczytu.");
const instant = z.iso.datetime({offset:true}).optional().describe("Data i czas RFC 3339 ze strefą czasową.");
export function registerYoutubeTools(server: McpServer, env: { YOUTUBE_API_KEY?: string }): void {
  async function get(endpoint: YoutubeEndpoint, params: YoutubeParams) {
    try { return await youtubePage(env.YOUTUBE_API_KEY, endpoint, params); }
    catch (error) { throw new InputError(error instanceof Error ? error.message : "YouTube: błąd odczytu."); }
  }
  readTool(server, "youtube_search", "Wyszukaj publiczne filmy lub kanały. Jedna strona wyników; relevanceLanguage to preferencja, nie ścisły filtr języka. Zwracane daty publikacji i identyfikatory źródłowe.", {
    query: z.string().trim().min(1).max(500).describe("Fraza wyszukiwania; zachowuje składnię i słowa zapytania."),
    type: z.enum(["video","channel"]).default("video").describe("Rodzaj wyników: film lub kanał."),
    limit: pageSize,
    page_token: token,
    language: z.string().regex(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2})?$/).optional().describe("Preferowany język wyników, np. pl; nie ścisły filtr."),
    published_after: instant,
    published_before: instant,
    order: z.enum(["relevance","date","viewCount","title","rating"]).default("relevance").describe("Kolejność wyników: trafność, data, wyświetlenia, tytuł lub ocena."),
  }, async a => {
    if(a.published_after && a.published_before && Date.parse(a.published_after)>=Date.parse(a.published_before)) throw new InputError("YouTube: nieprawidłowy zakres dat.");
    const result = await get("search", {part:"snippet",q:a.query,type:a.type,maxResults:a.limit,pageToken:a.page_token,relevanceLanguage:a.language,publishedAfter:a.published_after,publishedBefore:a.published_before,order:a.order});
    return {...result,items:result.items.map((raw: unknown) => {
      const item = (raw && typeof raw === "object" ? raw : {}) as {id?: {videoId?: string;channelId?: string};snippet?: unknown};
      const id=item.id?.videoId ?? item.id?.channelId;
      return {id,kind:item.id?.videoId?"video":"channel",url:id?(item.id?.videoId?"https://www.youtube.com/watch?v=":"https://www.youtube.com/channel/")+id:undefined,snippet:item.snippet};
    })};
  });
  readTool(server,"youtube_get_video","Publiczne metadane filmu, bez transkrypcji i bez pobierania wideo.",{id:videoId},a=>get("videos",{part:"snippet,contentDetails,statistics,status",id:a.id}));
  readTool(server,"youtube_get_channel","Publiczne metadane kanału.",{id:channelId},a=>get("channels",{part:"snippet,statistics",id:a.id}));
  readTool(server,"youtube_list_captions","Lista dostępnych publicznych ścieżek napisów: język, typ i identyfikator; bez treści napisów. Pusta lista oznacza brak ścieżek zwróconych przez API, nie dowód braku napisów.",{id:videoId},a=>get("captions",{part:"snippet",videoId:a.id}));
  readTool(server,"youtube_comment_threads","Jedna strona publicznych komentarzy głównych filmu i liczba odpowiedzi; pełniejsze odpowiedzi pobierz osobno. Bez profili autorów.",{
    id:videoId,limit:pageSize,page_token:token,order:z.enum(["time","relevance"]).default("time").describe("Kolejność komentarzy: czas publikacji lub trafność.")
  },a=>get("commentThreads",{part:"snippet",videoId:a.id,maxResults:a.limit,pageToken:a.page_token,textFormat:"plainText",order:a.order}));
  readTool(server,"youtube_comment_replies","Jedna strona dostępnych odpowiedzi na komentarz główny; używaj nextPageToken aż do końca dostępnego zbioru.",{
    id:commentId,limit:pageSize,page_token:token
  },a=>get("comments",{part:"snippet",parentId:a.id,maxResults:a.limit,pageToken:a.page_token,textFormat:"plainText"}));
}
