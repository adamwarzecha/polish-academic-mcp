# Media Cloud v4 — IT #34 (31 December 2026)

Existing private PAMCP (production baseline `ca2b6d758bcaf85794d7bcdacf515dc0b55ee50a`), no new plugin. Official Python API contract: https://github.com/mediacloud/api-client/blob/main/mediacloud/api.py ; documentation: https://www.mediacloud.org/documentation/search-api-guide ; https://www.mediacloud.org/documentation/faqs . Secret `MEDIACLOUD_API_KEY` set in existing Worker `pamcp-private` by operator. Never read or log its value. Token authentication header, fixed public endpoint host, read-only single requests, no automatic retry/caching. Respect rate/quota (4000 weekly default; certain endpoints 2/min), Retry-After and exact pagination token.

Operations through existing `search` router:
- `mediacloud_collections`: find named collections and IDs.
- `mediacloud_sources`: find named sources and IDs, optionally in collection.
- `mediacloud_search`: literal Boolean query and from/to dates; requires explicit source IDs or collection IDs; returns metadata and cursor, no article bodies.
- `mediacloud_count`: matching and universe counts within the same query scope. These are counts of the provider's index, not complete press coverage.
No full-text download endpoint, no import, no personal targeting, no profile queries. Source URL/date metadata are candidates for assessment, do not claim publication times or completeness. Allowlist returned fields; no raw provider errors.

Local verification: 152/152 tests (four new tests incl. in-memory real MCP entrypoint with simulated network), private-cloud 3/3 tests PASS, cloud typecheck and Wrangler dry-run PASS. Live test pending. Rollback prior active version with both secrets f59f5909-98de-433a-86d6-cffada9e3910. Preserve all runtime config and assets; no unauthenticated access or new paid services.

## Initial production tests — 31 December 2026
Version 16 activated (a7fb74dd-00b9-4a7c-9e90-15d849911a82, deployment ab765168-609a-4239-b16b-59b2ffb4262d); all previous bindings and runtime config equal, assets retained. Actual authenticated directory: 16 collections matching Poland; Poland National 34412416, Poland State & Local 38380631. Historical query '"Szpital Południowy"', 10–16 June 2026, both collections: count 8 relevant / 14,063 indexed total, first page 5 records plus cursor; 4 exact URLs match existing CASE_0003 and 1 no match in registered scope (candidate only, no import). PAP directory source 119492, search for '"kredyt zaufania" AND "partiom"' in December returned 0; no inference of absence from the actual publisher. Source text cannot be downloaded by Media Cloud. Follow-up patch suppresses generic router footer suggesting unsupported get_record by Media Cloud ID; URL and metadata remain in output. Final version/readback pending.
