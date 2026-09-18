# LIB10-005 RED evidence (cycle 1, 2026-09-17)

Held stack: library_facet_world_held_stack on holocron_test_s10_gate
(fleet qwen3-embedding up; psql proof 104|68|35|26|174|1 and
deep,quick,web|archived,draft,published; seed gate passed documents=200).
Operator jar minted via real /api/auth/sign-in/email (HTTP 200).

Server-rendered walks (curl -b /tmp/s10-jar, HTML in this directory):

| gate step | URL | observed (RED) | expected (GREEN) |
|---|---|---|---|
| 15 | /library | 50 rows; NO library-result-count; NO Category/Research type group (row-derived Status + Share state only) | `50 of 200 documents`; four groups; 19-chip Category |
| 16 | /library?category=deep-research | SAME 50 unfiltered rows; chip ignored; no count | `1 document`; exactly document 2 |
| 21 | /library?category=deep-research&share=unshared | 50 rows; no `No matches` | `0 documents`; `No matches`; `Nothing matches these filters.` |
| 21b | ...&q=latency | `20 of 20 documents` over all 200; 20 rows | `0 documents` + `Nothing matched "latency" with these filters.` |

Today's facets derive from the 50 loaded rows (LibraryData.deriveFacets);
page.tsx reads only q and prefetches the constant {limit: 50}; the search
island passes facets=[]; the count renders only while q is set; Clear
filters keeps q.
