import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { Toaster } from "@/components/ui/toast";

import { DocumentScreen } from "./DocumentScreen";

/**
 * Authored props copied from the seed — never device reads. The wired page on
 * real device data is proven on the held stack by LIB11-003's states lane and
 * the two locked flows (LIB11-004, LIB11-005).
 *
 * `Document` is document 12's body exactly as `seededDocumentContent` writes
 * it (packages/platform/src/db/seed-e2e.ts:876-914), with its five figure
 * lines' destinations swapped for the files Storybook serves from
 * packages/web/public (`.storybook/main.ts` staticDirs) so the real
 * resolveAssetSrc join (`/` + `next.svg` → `/next.svg`) resolves in the
 * sandbox; captions and titles are the seed's own. `Document Long` is
 * document 18's first four sections verbatim
 * (packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md
 * lines 1-24). The incumbent `TextSelected` story left with AskAboutThis.
 */

const FIGURES = `![Research pipeline throughput across the seeded evaluation window](next.svg "Seeded evaluation chart #wide")

![Recovery sequence for interrupted synchronization requests](globe.svg "Recovery sequence")

![Storage fan-out across durable command replicas](window.svg "Replica fan-out")

![Publication timeline of the underlying research corpus](file.svg)

![Deployment topology referenced by the long-form evidence section](vercel.svg)`;

const DOCUMENT12_MARKDOWN = `# E2E Markdown Reading Fixture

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

\`\`\`ts
const result = await recoverDocument();
assert(result.isDurable);
\`\`\`

## Long-form evidence

Native readers must keep a coherent line length when a report contains detailed operational context. This paragraph intentionally describes the same deterministic fixture in enough prose to cross the initial viewport while remaining ordinary product content: a durable command produces a server-side record, Zero synchronizes that record to the device, and the article screen preserves both the content hierarchy and the operator's path back to the library.

The second long paragraph ensures that scrolling reaches a true ending rather than only a short body. It records that recovery should be observable, source links should be reachable, and document-level actions should remain available after the user has read the complete evidence. The fixture is deterministic so a manual run can distinguish rendering regressions from changing upstream content.

## Completion

The end of this fixture is intentional: reaching it proves that the real scroll container handles headings, lists, a quote, a table, code, links, and long prose together.

## Figure evidence

${FIGURES}`;

const DOCUMENT18_FIRST_FOUR_SECTIONS = `## Why inference cost curves decide where models run

Every deployment decision for a language model eventually collapses into a curve. The vertical axis is cost in one of its honest currencies — dollars per million tokens, watts per token, milliseconds of tail latency, or the amortized depreciation of a device the user already owns — and the horizontal axis is load: requests per second, tokens per second, or concurrent sessions on a shared accelerator. The curve is not a metaphor. It is a measured relationship between throughput and marginal cost, and every serious platform team that operates inference at scale has a version of it pinned to a wall, argued over in design reviews, and quietly consulted before any commitment to hardware is signed. What makes edge inference interesting is that the curve has a different shape on a phone, a headset, a vehicle, or a small fanless node than it does in a hyperscale datacenter, and the differences are not subtle. A datacenter accelerator at high utilization rides a gentle slope in which doubling load roughly doubles cost until thermal limits intrude. An edge device has a wall. The wall arrives early, it arrives hard, and everything about scheduling, quantization, and batching on the edge exists to move that wall a few centimeters to the right without breaking the guarantees that drove the workload to the edge in the first place.

The reason teams accept the wall is that the alternative has its own curve: a transport tax, a tenancy risk, an availability dependency, and a recurring bill that grows linearly with success. Edge inference trades a steep local curve for the removal of a distant one, and the trade only makes sense if the local curve is understood precisely enough to predict where it bites. This document walks through the shape of that curve piece by piece: throughput versus batch size, memory bandwidth ceilings, the economics of precision, energy per token, break-even points against cloud inference, cold starts, fleet heterogeneity, the software stack, network economics, failure modes, procurement, and finally a practical method for drawing the curve for your own workload rather than borrowing someone else's.

## The anatomy of a throughput curve

A throughput curve for a fixed model on a fixed device has three regions, and the discipline of reading them well is most of the operational craft of edge inference. In the first region the accelerator is starved: utilization is low, per-token cost is dominated by fixed overheads such as kernel launch latency, weight streaming from flash, and the Python or runtime glue between steps, and adding load is nearly free. In the second region the device operates near its knee: utilization is high, the fixed overheads are amortized across a deep pipeline, and marginal cost per token approaches the physical floor imposed by memory bandwidth and compute throughput. In the third region the device saturates: queues grow without bound, latency percentiles detach from the mean, and throughput itself flattens or regresses as cache thrash, thermal throttling, and swapping between resident tensors consume the very resources that were producing tokens. The art is to operate in the second region and to recognize, from telemetry, which region you are actually in, because the three regions look deceptively similar in averages and radically different in tails.

Measuring the curve honestly requires holding everything else constant while sweeping one variable, which is harder than it sounds on a device that shares thermal envelope, memory bandwidth, and battery rails with a user interface, a radio, and an operating system that reserves the right to do background work. A curve measured with the screen off and the radio idle is not the curve your users will experience on a commute. The honest measurement harness for edge inference therefore looks more like a laboratory protocol than a benchmark script: fixed thermal state, controlled background load, repeated sweeps in both directions to expose hysteresis, and percentile reporting rather than means, because the mean of a bimodal latency distribution describes neither of its modes. Teams that skip this discipline discover the curve's regions empirically, in production, at the worst possible times.

## Latency under batch load

Latency under batch load is the constraint every inference operator eventually runs into, and on edge hardware it arrives faster than anywhere else. On a datacenter accelerator with high-bandwidth memory and large silicon, doubling batch size from 8 to 16 to 32 typically keeps raising throughput in near-linear fashion because the compute array is wide enough that weight loads are amortized across many sequences at once. On a phone-class system-on-chip or a small fanless edge node the story inverts quickly. The weight matrices of a practical model occupy a fixed slice of a much smaller memory pool, memory bandwidth is a fraction of a datacenter part, and the arithmetic units saturate after a handful of concurrent sequences. On our reference node, measured across repeated two-direction sweeps with thermal state pinned. Batch size above 32 stops improving throughput on the smaller node, and beyond that point each additional slot adds latency to every other slot while the tokens-per-second needle sits perfectly still. The curve does not bend gracefully there; it flattens against a ceiling that is structural, not tunable.

The practical consequence is that edge batching strategy must be derived from measurement, not inherited from cloud folklore. A scheduler that admits unbounded concurrent sequences will park itself past the knee and degrade every session it serves. A scheduler that knows the knee, exposes it as a configuration constant measured on real hardware, and sheds or defers excess load instead preserves the latency of the sessions it admits. The right batch limit also moves with quantization choices, context length, and model revision, which is why the limit belongs in configuration reviewed alongside the model artifact rather than buried in a scheduler written once and forgotten. Teams that treat the knee as a measured property of a specific model-on-device pairing, re-measured on every material change, keep their tail latencies flat as load grows right up to the admission boundary; teams that guess it discover the plateau as a mysterious scaling anomaly that no amount of horizontal duplication fixes, because every duplicate is flat in exactly the same place.

## Memory bandwidth: the quiet ceiling

The knee described above is usually a memory-bandwidth wall wearing a throughput costume. Autoregressive decoding is memory-bound for practical model sizes: every generated token requires streaming the full set of active weights past the arithmetic units at least once, and the arithmetic units are fast enough that they spend most of their cycles waiting for bytes. The quantity that decides tokens per second on an edge device is therefore not TOPS, the number that marketing materials print in large type, but bytes per second from the memory system divided by bytes per token, which is itself the model's active parameter count times bytes per parameter after quantization. A device with 68 gigabytes per second of usable bandwidth running a 4-bit quantized 8-billion-parameter model cannot exceed roughly two thousand weight-streams per second in the theoretical best case, and real kernels achieve a fraction of that once attention, key-value caches, and activation traffic take their share. The TOPS number has not changed; the honest ceiling was decided by the memory bus all along.

This reframing explains several otherwise puzzling phenomena in edge deployments. Speculative decoding helps not because it adds compute but because it changes bytes per token, amortizing the weight stream across several proposed tokens per step. Quantization helps for the same reason, and the bandwidth saved by moving from 8-bit to 4-bit weights is usually worth far more than the accuracy lost, up to a quality cliff that must be measured per model rather than assumed. Key-value cache management becomes a first-class cost: a long context multiplies per-step cache traffic, and cache eviction or paging strategies that would be micro-optimizations in the datacenter become the difference between a usable and an unusable tail latency on device. When a platform team asks why their edge throughput stopped improving after a model upgrade, the answer is very often that the upgrade grew bytes per token past a bandwidth budget that was already spoken for, and the remediation runs through precision, pruning, or speculative techniques rather than through any amount of batch tuning.
`;

const meta = {
  title: "Screens/Document",
  component: DocumentScreen,
  parameters: {
    nextjs: { appDirectory: true },
  },
} satisfies Meta<typeof DocumentScreen>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Document 12 (share-e2e-figures): the seeded five-figure body, assetBase `/`. */
export const Document: Story = {
  args: {
    state: "document",
    title: "Edge Inference Cost Curves",
    markdown: DOCUMENT12_MARKDOWN,
    assetBase: "/",
    publishedAt: "2026-03-12T12:00:00.000Z",
    publishedAtLabel: "12 March 2026",
    category: "ai-roi",
    readingTime: "2 min",
    wordCount: "328 words",
  },
};

/** Document 18 (share-e2e-long), lines 1-24: four sections, no figures. */
export const DocumentLong: Story = {
  args: {
    state: "document",
    title: "Edge Inference Cost Curves",
    markdown: DOCUMENT18_FIRST_FOUR_SECTIONS,
    assetBase: "/",
    publishedAt: "2026-03-12T12:00:00.000Z",
    publishedAtLabel: "12 March 2026",
    category: "research",
    readingTime: "25 min",
    wordCount: "4,925 words",
  },
};

/**
 * LIB11-006's wave-B proof surface: the operator document state with its
 * delegated heading-anchor copy link, wrapped in the app's real <Toaster> —
 * the exact way the (app) layout mounts it — so the `Link copied`
 * confirmation renders through the same manager the shell uses. Same
 * document-18 args as `Document Long`; its four `##` headings are the copy
 * targets.
 */
export const CopyAnchor: Story = {
  args: { ...DocumentLong.args },
  decorators: [
    (Story) => (
      <Toaster>
        <Story />
      </Toaster>
    ),
  ],
};

export const NotFound: Story = {
  args: { state: "not-found" },
};

export const DeviceAsleep: Story = {
  args: {
    state: "device-unreachable",
    status: "asleep",
    onRetry: () => {},
  },
};

export const DeviceUnauthorized: Story = {
  args: {
    state: "device-unreachable",
    status: "unauthorized",
  },
};
