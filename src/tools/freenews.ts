import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readTool, InputError } from "./shared.js";
import { freeNewsRequest } from "./freenews-client.js";

const time = z.union([z.iso.date(), z.iso.datetime({ offset: true })]).optional();
export function registerFreeNewsTools(server: McpServer, env: { FREENEWS_API_KEY?: string }): void {
  readTool(server, "freenews_search", "Wyszukaj w indeksie artykułów prasowych Free News API. Zwraca metadane i adresy, bez treści. Okno darmowego planu obejmuje 30 dni z dobowym opóźnieniem; brak wyników nie dowodzi braku publikacji. Paginacja po przesunięciu.", {
    query: z.string().trim().min(1).max(500).describe("Fraza wyszukiwania, wszystkie słowa wymagane."),
    country: z.string().regex(/^[A-Z]{2}(,[A-Z]{2})*$/).optional().describe("Kraje wydawców, oddzielone przecinkiem (np. PL)."),
    lang: z.string().regex(/^[a-z]{2}(,[a-z]{2})*$/).optional().describe("Języki artykułów (np. pl)."),
    host: z.string().regex(/^[a-z0-9.-]+(,[a-z0-9.-]+)*$/).max(1000).optional().describe("Dokładne domeny wydawców oddzielone przecinkami."),
    from: time.describe("Początek przedziału w UTC (włącznie)."),
    to: time.describe("Koniec przedziału w UTC (wyłącznie)."),
    sort: z.enum(["date","date_asc","crawled","crawled_asc","relevance"]).default("date_asc").describe("Kolejność wyników (data, czas pozyskania lub trafność)."),
    limit: z.number().int().min(1).max(50).default(10).describe("Liczba rekordów w jednej odpowiedzi (1–50)."),
    offset: z.number().int().min(0).max(9900).default(0).describe("Przesunięcie wyników do następnej strony."),
    include_rewriters: z.boolean().default(true).describe("Uwzględnij także przedruki i agregatory dostępne u dostawcy."),
    has_text: z.boolean().optional().describe("Opcjonalny filtr dostępności tekstu w indeksie."),
  }, async a => {
    if (a.from && a.to && Date.parse(a.from) >= Date.parse(a.to)) throw new InputError("Free News API: nieprawidłowy zakres dat.");
    return freeNewsRequest(env.FREENEWS_API_KEY, "search", { q: a.query, country: a.country, lang: a.lang, host: a.host, from: a.from, to: a.to, sort: a.sort, size: a.limit, offset: a.offset, include_rewriters: a.include_rewriters, has_text: a.has_text, full_text: false });
  });
  readTool(server, "freenews_get_article", "Pobierz zapisaną w indeksie wersję jednego artykułu po dokładnym URL z wyniku. Nie gwarantuje obecności ani kompletności tekstu; nie odczytuje aktualnej strony wydawcy.", {
    id: z.url({ protocol: /^https?$/ }).max(4096).describe("Dokładny adres URL artykułu z wyniku wyszukiwania; nie zmieniaj adresu.")
  }, a => freeNewsRequest(env.FREENEWS_API_KEY, "article", { url: a.id, full_text: true }));
}
