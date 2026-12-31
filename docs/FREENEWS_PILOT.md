# Free News API — IT #34 / candidate (2026-12-31)

Production remains unchanged pending authentication and source validation.
Baseline private-cloud: 00bfa5e54d419d2acc06d2a6e55cbcbc2e4fac0c.
Two operations wired through the existing three-tool MCP router:
- `search` with `sources:["freenews"]`: metadata only, explicit country/language/host/date, offset pagination, inclusion of available republishers by default.
- `get_record` with `id:"freenews:<exact-url>"`: indexed version, not live publisher page. Text is marked unverified or absent; publication/crawl metadata remain distinct. No corpus write or persistent cache.

Provider documentation: https://freenewsapi.ai/docs/search ; https://freenewsapi.ai/docs/article ; https://freenewsapi.ai/docs/fields ; https://freenewsapi.ai/pricing ; https://freenewsapi.ai/sources/by-country/pl .
Free plan at time of review: 3000 requests/month, 2/s, rolling 30 days, 24-hour delay. Provider says about one-third of corpus carries article bodies; leading publishers may expose metadata only. Header-based secret FREENEWS_API_KEY, no secret in Git/logs/URL. No automatic retry.
GNews documentation currently does not list Poland or Polish: https://gnews.io/docs/search-endpoint . Defer integration until support/coverage is established. Media Cloud for historical URL discovery (not text), Common Crawl for archive lookup remain candidates.

Local acceptance: npm test 148/148 PASS including 4 newly added Free News tests (mocked network, actual in-memory MCP router search + exact URL get_record); cloud TypeScript noEmit PASS. Live API NOT_TESTED, no account key yet. Active private Worker pamcp-private has no FREENEWS_API_KEY binding as of this check. On operator registration, set a secret directly in this Worker's Variables and Secrets page, without writing credentials to the repository or chat. Before production cutover, run a small authenticated search and lookup; compare known results, dates, URL, text completeness, retention rights; verify no 429/402 or leakage; no bulk extraction. Maintain existing owner-only OAuth and preserve bindings, assets and live prior deployment. Record limitations. No paid plan. Stage first; no public preview, no production deployment merely from this candidate.
