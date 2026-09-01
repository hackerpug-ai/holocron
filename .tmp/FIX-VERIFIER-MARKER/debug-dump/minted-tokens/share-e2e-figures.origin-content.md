# E2E Markdown Reading Fixture

## Native document fidelity

This seeded article verifies **bold emphasis**, *italic emphasis*, and a [secure source](https://example.com/e2e-markdown-source) inside the same real document reader used by saved knowledge.

> A quoted callout must remain visually distinct and constrained to the reader width.

### Recovery checklist

- Preserve the originating list position when returning.
- Keep long paragraphs readable without horizontal clipping.
- Retain document actions after scrolling to the end.

1. Synchronize durable data.
2. Render its structured content.
3. Recover navigation context.

| Surface | Expected behavior |
| --- | --- |
| Reader | Structured text remains legible |
| Back | Returns to the same article list |

```ts
const result = await recoverDocument();
assert(result.isDurable);
```

## Long-form evidence

Native readers must keep a coherent line length when a report contains detailed operational context. This paragraph intentionally describes the same deterministic fixture in enough prose to cross the initial viewport while remaining ordinary product content: a durable command produces a server-side record, Zero synchronizes that record to the device, and the article screen preserves both the content hierarchy and the operator's path back to the library.

The second long paragraph ensures that scrolling reaches a true ending rather than only a short body. It records that recovery should be observable, source links should be reachable, and document-level actions should remain available after the user has read the complete evidence. The fixture is deterministic so a manual run can distinguish rendering regressions from changing upstream content.

## Completion

The end of this fixture is intentional: reaching it proves that the real scroll container handles headings, lists, a quote, a table, code, links, and long prose together.

## Figure evidence

![Research pipeline throughput across the seeded evaluation window](assets/00000000-0000-77cf-a990-297acca9f8ce "Seeded evaluation chart #wide")

![Recovery sequence for interrupted synchronization requests](assets/00000000-0000-78ef-ac20-a38380222349 "Recovery sequence")

![Storage fan-out across durable command replicas](assets/00000000-0000-737e-9d49-1dffb4c2ef28 "Replica fan-out")

![Publication timeline of the underlying research corpus](http://127.0.0.1:4111/article/share-e2e-figures/assets/00000000-0000-78ef-ac20-a38380222349)

![Deployment topology referenced by the long-form evidence section](http://127.0.0.1:4111/article/share-e2e-figures/assets/00000000-0000-737e-9d49-1dffb4c2ef28)