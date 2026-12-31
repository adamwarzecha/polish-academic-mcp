/** Free News API: single-page, read-only requests without retry or persistent caching. */
type Params = Record<string, string | number | boolean | undefined>;
const allowed = {
  search: ["q", "country", "lang", "host", "from", "to", "sort", "size", "offset", "has_text", "include_rewriters", "full_text"],
  article: ["url", "full_text"],
} as const;
type Endpoint = keyof typeof allowed;
type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Free News API: nieprawidłowy schemat odpowiedzi.");
  return value as JsonObject;
}
function asArticle(value: unknown, includeText: boolean) {
  const article = object(value);
  if (typeof article.url !== "string" || !/^https?:\/\//i.test(article.url)) throw new Error("Free News API: brak adresu artykułu.");
  const { text } = article;
  // Do not surface arbitrary provider-supplied extras (including ads and tool suggestions).
  const meta: JsonObject = {};
  for (const field of ["id","url","title","description","published_at","date_source","crawled_at","host","sitename","country","country_source","lang","tld","author","categories","source_topics","quality","image","score"]) {
    if (Object.hasOwn(article,field)) meta[field] = article[field];
  }
  return {
    ...meta,
    get_record: "freenews:" + article.url,
    ...(includeText ? { text: typeof text === "string" && text.trim() ? text : null, text_status: typeof text === "string" && text.trim() ? "PROVIDER_TEXT_UNVERIFIED" : "NO_BODY_RETURNED" } : { text_status: "NOT_REQUESTED" }),
  };
}
export async function freeNewsRequest(key: string | undefined, endpoint: Endpoint, params: Params, fetcher: typeof fetch = fetch) {
  if (!key?.trim()) throw new Error("Free News API: brak sekretu FREENEWS_API_KEY.");
  if (!Object.hasOwn(allowed, endpoint)) throw new Error("Free News API: niedozwolona operacja.");
  const url = new URL("https://freenewsapi.ai/v1/" + endpoint);
  for (const [k,v] of Object.entries(params)) {
    if (!(allowed[endpoint] as readonly string[]).includes(k)) throw new Error("Free News API: niedozwolony parametr.");
    if (v !== undefined) url.searchParams.set(k, String(v));
  }
  let response: Response;
  try {
    response = await fetcher(url.href, { method: "GET", headers: { Authorization: "Bearer " + key.trim(), Accept: "application/json" }, signal: AbortSignal.timeout(12000), redirect: "error", cache: "no-store" });
  } catch {
    throw new Error("Free News API: błąd transportu (bez ponowienia).");
  }
  if (!response.ok) {
    const retry = response.headers.get("Retry-After");
    const safeRetry = retry && /^\d{1,10}$/.test(retry) ? " Retry-After: " + retry + " s." : "";
    throw new Error("Free News API: HTTP " + response.status + "." + safeRetry);
  }
  let body: JsonObject;
  try { body = object(await response.json()); }
  catch { throw new Error("Free News API: nieprawidłowa odpowiedź JSON."); }
  const provenance = {
    source_url: url.href,
    retrieved_at: new Date().toISOString(),
    history_days: response.headers.get("X-History-Days"),
    delay_hours: response.headers.get("X-Data-Delay-Hours"),
    note: "Wynik z indeksu dostawcy, nie odczyt strony wydawcy. Kompletność i prawa do tekstu wymagają weryfikacji.",
  };
  if (endpoint === "article") {
    if (body.url !== params.url) throw new Error("Free News API: zwrócono inny adres artykułu.");
    return { ...provenance, article: asArticle(body, true) };
  }
  if (!Array.isArray(body.results)) throw new Error("Free News API: brak listy wyników.");
  const { results } = body;
  const meta: JsonObject = {};
  for (const field of ["total","total_is_lower_bound","took_ms"]) {
    if (typeof body[field] === "number" || typeof body[field] === "boolean") meta[field] = body[field];
  }
  const offset = Number(params.offset ?? 0);
  const size = Number(params.size ?? 10);
  return {
    ...meta, ...provenance, offset, size,
    next_offset_candidate: results.length === size && offset + size <= 9900 ? offset + size : null,
    results: results.map(a => asArticle(a, false)),
  };
}
