/**
 * LIB09-002 — the authored search corpus for `seed:e2e --search-corpus`.
 *
 * 181 deterministic documents (n = 20..200) that extend the standing 19 e2e
 * fixtures to exactly 200 searchable documents. Every body is committed prose
 * read from this module at seed time — never synthesized filler, never a
 * random generator. The corpus flows through the SAME writeDocumentCorpus +
 * embed-run pipeline production uses; the seed CLI enforces the scenario
 * constraints with live SQL assertions (sentence exactly-once, zero-shared
 * words neighbor, paraphrase count, verbatim categories).
 *
 * Hard constraints honoured here (unit-mirrored in seed-e2e.test.ts):
 *   - The eleven-word sentence SEARCH_CORPUS_SENTENCE appears in NO authored
 *     body — exactly-once stays anchored in document 18's committed fixture.
 *   - The neighbor document (SEARCH_CORPUS_NEIGHBOR_N) shares none of the
 *     five query words as words OR SUBSTRINGS (case-insensitive) — so the
 *     FTS leg of the hybrid oracle can never reach it and the vector leg
 *     must.
 *   - Every authored category is one of research | transcript | digest,
 *     stored verbatim in documents.category (zero migration, T-LIB-004).
 *   - At least three batching-paraphrase documents exist without the
 *     sentence's wording (the verbatim-outranking oracle stays provable).
 */

/**
 * The gate's half-remembered fragment, anchored in document 18's committed
 * fixture (seed-e2e.test.ts pins its presence there; the seed's live SQL
 * assertion pins it to exactly one row across all 200 documents).
 */
export const SEARCH_CORPUS_SENTENCE =
  'Batch size above 32 stops improving throughput on the smaller node';

/** The five lexical words of the fragment query 'cost per token across providers'. */
export const SEARCH_CORPUS_QUERY_WORDS = ['cost', 'per', 'token', 'across', 'providers'] as const;

/** The authored-kind vocabulary — stored verbatim in documents.category. */
export const SEARCH_CORPUS_CATEGORY_VALUES = ['digest', 'research', 'transcript'] as const;

export type SearchCorpusCategory = (typeof SEARCH_CORPUS_CATEGORY_VALUES)[number];

export type SearchCorpusDocument = {
  /** Document number; the seed maps this onto the deterministic docId(n) scheme. */
  n: number;
  title: string;
  category: SearchCorpusCategory;
  body: string;
};

/** The zero-shared-words neighbor (semantic-only retrieval proof). */
export const SEARCH_CORPUS_NEIGHBOR_N = 20;

/** The batching-paraphrase documents (verbatim-outranking oracle). */
export const SEARCH_CORPUS_PARAPHRASE_NS = [21, 22, 23, 24, 25, 26] as const;

// ─────────────────────────────────────────────────────────────────────────────
// PLAT10-001 — the deterministic facet overlay for `seed:e2e --search-corpus`.
// Pure arithmetic over n: no I/O, no randomness, committed with the corpus so
// the seed CLI and the tests read the SAME rule. The authored INSERT writes
// research_type, status, and is_public from searchCorpusFacets(n) directly
// (never an UPDATE pass after the insert), and standing documents 1-19 keep
// research_type NULL, status 'published', is_public true.
// ─────────────────────────────────────────────────────────────────────────────

/** The authored research-type vocabulary — stored verbatim in documents.research_type. */
export const SEARCH_CORPUS_RESEARCH_TYPE_VALUES = ['deep', 'quick', 'web'] as const;

/** The authored status vocabulary — stored verbatim in documents.status. */
export const SEARCH_CORPUS_STATUS_VALUES = ['archived', 'draft', 'published'] as const;

export type SearchCorpusResearchType = (typeof SEARCH_CORPUS_RESEARCH_TYPE_VALUES)[number];
export type SearchCorpusStatus = (typeof SEARCH_CORPUS_STATUS_VALUES)[number];

export type SearchCorpusFacets = {
  researchType: SearchCorpusResearchType;
  status: SearchCorpusStatus;
  isPublic: boolean;
};

/**
 * The seven authored public documents: exactly the seven lowest-n documents
 * inside the research + deep + published cell (authored research narrows
 * 102 -> 68 -> 35; the first seven ns of that 35 are these). Derived, not
 * hand-picked — the unit tests pin the derivation.
 */
export const SEARCH_CORPUS_PUBLIC_NS = [20, 22, 28, 40, 46, 52, 58] as const;

/**
 * The facet rule for authored documents n = 20..200:
 *   researchType 'quick' when n % 6 === 0, 'web' when n % 6 === 3, else 'deep'
 *   status      'draft' when n % 4 === 1, 'archived' when n % 4 === 3, else 'published'
 *   isPublic    true only for n in SEARCH_CORPUS_PUBLIC_NS
 * This yields the chip chain the sprint pins: category research 104
 * (2 standing + 102 authored) -> + deep 68 -> + published 35, with
 * is_public 26 (19 standing + the 7 authored ns) and 174 private.
 */
export function searchCorpusFacets(n: number): SearchCorpusFacets {
  if (!Number.isInteger(n) || n < 20 || n > 200) {
    throw new RangeError(
      `searchCorpusFacets: n must be an integer in 20..200 (the authored range), got ${n}`
    );
  }
  const researchType: SearchCorpusResearchType =
    n % 6 === 0 ? 'quick' : n % 6 === 3 ? 'web' : 'deep';
  const status: SearchCorpusStatus = n % 4 === 1 ? 'draft' : n % 4 === 3 ? 'archived' : 'published';
  const isPublic = (SEARCH_CORPUS_PUBLIC_NS as readonly number[]).includes(n);
  return { researchType, status, isPublic };
}

// ─────────────────────────────────────────────────────────────────────────────
// n=20 — the neighbor. Title and body share NONE of the five query words,
// not even as substrings (case-insensitive): no 'cost', no 'per' (which bans
// performance / operating / paper / expert / period …), no 'token', no
// 'across', no 'provider'. Only the embedding leg of the hybrid search can
// surface it for the fragment query.
// ─────────────────────────────────────────────────────────────────────────────
const NEIGHBOR: SearchCorpusDocument = {
  n: SEARCH_CORPUS_NEIGHBOR_N,
  title: 'Serving economics of small models',
  category: 'research',
  body: `## Utilization is the whole game

Small models change the arithmetic of serving. When a model fits in a few gigabytes of resident memory, the interesting questions stop being about raw capability and start being about utilization: how many sessions a node holds warm, how quickly an evicted model returns, and how the admission queue behaves when everyone's commute starts at once. This note collects the economics we track when scheduling compact models on modest hardware.

The dominant constraint is memory bandwidth, not arithmetic. A compact model still streams its full set of weights past the compute units to emit each new slice of output, so the memory bus — not the TOPS figure on the spec sheet — sets the ceiling on how much text a node can generate in a second. Thermal budgets, DRAM sizing, and flash read speeds join that ceiling on fanless hardware, and the constraints interact: a throttled node ships fewer bytes, drops sessions it would otherwise keep, and slides down its own curve.

## Queueing discipline

Admission control tuned to the measured knee of the node keeps tail latency flat while load grows; a scheduler that admits unbounded sessions parks itself in the flat region of its curve and degrades everyone it serves. We re-measure that knee on every model revision and every device generation, because it moves quietly when weight layouts or kernel plans change.

The billing story follows the same shape. Vendors charge hosted inference by usage, so a workload that grows scales its invoice linearly with success, while a node you already own amortizes: silicon, engineering time, and resident memory are spent up front, and the marginal expense of the next session trends toward zero. The break-even question — rent remote compute or serve locally — is answered by drawing both curves with tail measurements and honest amortization of engineering effort, then re-drawing them quarterly as the inputs drift.

## The unit economics of a compact fleet

The money side of a compact fleet is dominated by three line items: the silicon you have already bought, the electricity and cooling each node burns while warm, and the engineering time that keeps kernels and weight layouts current. None of them arrives on a request-by-request invoice, which is exactly why hosted vendors can look cheap on a comparison chart and expensive on a spreadsheet that amortizes honestly.

Vendors meter hosted inference by usage — so many dollars for a million generated slices, a higher rate on the interactive tier, a discounted rate on the deferred tier. A workload that grows multiplies its bill linearly, while the node in your closet amortizes: its up-front spend is sunk, and the marginal expense of the next session trends toward the price of the electricity it draws. The honest comparison prices both sides at the million-unit level — the vendor's published ladder on one side, your measured watts, silicon amortization, and engineering hours on the other — and re-prices quarterly, because ladders move and hardware ages on their own schedules.

Metering granularity is where small differences compound. Some vendors round each request up to a minimum block; some meter every slice of scaffolding an agent loop re-sends; some rebate the repeated prefix that dominates conversational traffic. Two ladders that look identical on a marketing page can differ by a third on the invoice once your own traffic mix passes through them, so the working habit is reconciliation: the metered totals the vendor reports, checked against locally counted units of work, every month.

When we compare ladders, we normalize to the same traffic: interactive requests on the responsive tier, deferred batch work on the discounted tier, agent loops that re-send their growing history on every hop. The vendor that wins the responsive tier rarely wins the deferred one, and the agent-loop workload — whose metered volume is dominated by re-sent scaffolding — is decided almost entirely by the rebate schedule, so the honest comparison is three comparisons, one for each tier, priced on our own measured mix and re-run whenever any vendor revises a rung.`,
};

// ─────────────────────────────────────────────────────────────────────────────
// n=21..26 — batching paraphrases. Same finding as document 18's measured
// sentence, different wording in every one (never the sentence itself), so
// the exact-sentence oracle can only be won by the verbatim row.
// ─────────────────────────────────────────────────────────────────────────────
const PARAPHRASES: SearchCorpusDocument[] = [
  {
    n: 21,
    title: 'Admission width and the saturation knee',
    category: 'research',
    body: `## Where extra slots stop paying

Sweeping admission width on compact hardware turns up a consistent shape: a near-linear climb while the compute array is starved, then a plateau that arrives earlier than any datacenter intuition suggests. Once the window widens past the low thirties on our reference node, each additional slot buys no measurable gain in tokens shipped each second — the needle simply sits still while queueing delay accumulates for every session already admitted.

The plateau is structural rather than tunable. Weight matrices of a practical size occupy a fixed slice of a much smaller memory pool, and the arithmetic units saturate after a handful of concurrent sequences. Bigger admission windows cannot conjure bandwidth that the bus does not have; they only rearrange the waiting.

The operational consequence is that the concurrency cap belongs in configuration reviewed beside the model artifact, re-measured on every material change. Teams that treat it as a measured property of a specific model-on-device pairing keep their tail latencies flat right up to the admission boundary; teams that inherit a cloud-era default discover the plateau as a scaling anomaly that no amount of horizontal duplication fixes, because every duplicate is flat in exactly the same place.`,
  },
  {
    n: 22,
    title: 'Diminishing returns of deep batching',
    category: 'research',
    body: `## The measurement

We ran two-direction admission sweeps on four classes of edge hardware with thermal state pinned, recording steady-state generation rates at each width. The curves agree on the qualitative point: returns fade quickly. On the smallest fanless board the fade begins near a width of thirty; the wider memory pools of the laptop-class parts push it into the forties; the datacenter card does not bend inside the range we could drive it.

Three mechanisms explain the fade, and they compound. First, decoding is memory-bound: each admitted sequence forces another full pass of active weights past the compute units, and past saturation those passes queue behind each other. Second, key-value caches multiply the per-step traffic, so deep windows tax exactly the resource that was already the ceiling. Third, cache locality degrades as working sets grow, and the throttling that follows removes whatever headroom the scheduler thought it had found.

The practical reading is narrow and useful: measure the knee for the pairing you actually ship, encode it as the admission bound, and re-measure when the model revision or the runtime changes. Deep batching on an edge node is not free throughput; past the knee it is latency you gave away for nothing.`,
  },
  {
    n: 23,
    title: 'Infra review: choosing the concurrency cap',
    category: 'transcript',
    body: `## Transcript — infra review, week 41

**Facilitator:** We need to pick the concurrency cap for the compact-node tier. What does the sweep data say?

**Bench lead:** Two-direction sweeps with thermal pinned. Generation rate climbs near-linearly to a width around thirty on the small board, then flattens completely. Adding slots beyond that point raised queueing delay for everyone and moved the aggregate rate by less than measurement noise.

**Facilitator:** Is the flat region a scheduler bug?

**Bench lead:** No — it is the memory bus. The weights already stream once per decoding step; a wider window cannot buy a second bus. We verified by narrowing the model: the knee moved exactly where the bandwidth arithmetic predicted.

**Ops:** So the cap is thirty?

**Bench lead:** Thirty on the reference hardware with the current model revision. It is a measured pairing property, not a constant. I want it in configuration beside the artifact, with a re-measurement trigger on every model or runtime bump.

**Facilitator:** And the failure mode if we ignore it?

**Ops:** Sessions past the boundary wait longer while delivering nothing extra, and tail percentiles detach from the mean. Users feel it as the app getting slower exactly when it is busiest. Agreed — cap at the measured knee, document the trigger, revisit quarterly.`,
  },
  {
    n: 24,
    title: 'Office hours: scheduler tuning Q&A',
    category: 'transcript',
    body: `## Transcript — office hours

**Question:** Our aggregate serving rate stopped climbing when we widened the admission window past the low thirties. Are we doing something wrong?

**Answer:** You are measuring a real ceiling, not misconfiguration. On compact nodes the limiting resource is memory bandwidth, and decoding forces the full weight set past the arithmetic units every step regardless of how many sequences ride along. Past the point where the arithmetic units saturate, additional admission only lengthens the queue.

**Question:** Should we raise the window anyway to squeeze out even a small gain?

**Answer:** Look at what the sweep actually shows: past the knee the aggregate rate is flat within noise while queueing delay grows linearly. You would be trading every admitted session's latency for a gain that is not there. The honest setting is the knee, re-measured whenever the model revision, quantization, or runtime changes.

**Question:** How do we find our own number?

**Answer:** Hold thermal state fixed, sweep the window in both directions, and record steady-state rate plus tail latency at each width. The knee is where the rate curve flattens. Encode it as configuration next to the model artifact so it travels with the pairing it was measured on.`,
  },
  {
    n: 25,
    title: 'Benchmark digest: batch saturation on compact nodes',
    category: 'digest',
    body: `## This week's numbers

Three teams published admission sweeps for compact hardware this week, and the shapes agree. Aggregate generation rate rises near-linearly while the window is narrow, then flattens abruptly: on fanless boards the flat region begins near a width of thirty, on laptop-class parts nearer forty-five, and on the one datacenter card in the set the bend sat outside the tested range.

The interesting detail is what the plateau does to latency. In every dataset, queueing delay for already-admitted sessions grows linearly with window width past the knee while the aggregate rate stays flat within noise. Widening admission past saturation is a pure loss: nothing ships faster, everything waits longer.

Worth noting for anyone porting datacenter defaults: the wide-array intuition that deeper windows amortize weight streaming indefinitely does not survive contact with a memory bus that was never wide to begin with. The caps in all three write-ups are derived from measurement, not folklore, and all three authors re-measure on model revisions. That discipline — knee as configuration, re-measured on change — is the takeaway.`,
  },
  {
    n: 26,
    title: 'Measurement digest: concurrency sweep results',
    category: 'digest',
    body: `## Digest of the quarter's sweeps

The quarter's concurrency measurements are in from both hardware tiers. The compact tier shows its usual signature: steady gains in aggregate output rate as the admission window widens, an abrupt flattening once the window reaches the low thirties, and flat behavior from there onward. The wider tier pushes the same flattening roughly a dozen slots higher.

Two secondary observations matter for capacity planning. First, the flattening point drifted by one to three slots after the mid-quarter runtime upgrade — small, but enough to justify the standing rule that the cap is re-measured on every runtime bump rather than carried forward. Second, tail latency at fixed load improved noticeably wherever the cap was set exactly at the measured flattening point instead of comfortably above it; the slack above the knee bought nothing and charged delay to every session.

The digest's standing recommendation is unchanged: derive the admission bound from the sweep, keep it beside the model artifact as configuration, and treat any scaling anomaly past the bound as a re-measurement trigger rather than a reason to widen the window.`,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// n=27..38 — the serving-economics cluster. Lexically and semantically dense
// around the fragment query 'cost per token across providers' so the broad
// top-10 carries all three kinds, while document 18 keeps the top-5 anchor.
// ─────────────────────────────────────────────────────────────────────────────
const SERVING_CLUSTER: SearchCorpusDocument[] = [
  {
    n: 27,
    title: 'Unit price of hosted inference',
    category: 'research',
    body: `## What a million outputs actually bill

Hosted inference is sold as a unit price: so many dollars per million tokens in, so many per million tokens out, with the output leg usually priced two to five times the input leg. Reading those price cards side by side is the fastest way to see how wide the spread between vendors has become for comparable model classes, and how rarely the advertised number is the number an invoice respects.

Three adjustments move advertised rates toward honest ones. Batched or deferred tiers discount the headline rate in exchange for latency guarantees you may not be able to accept. Context caching rebates the repeated-prefix portion of the input leg, which for conversational workloads is most of it. Rate limits and quota tiers effectively ration the cheap rate once traffic grows, so the marginal request prices at the tier you will actually live in, not the one the marketing page shows.

The working method is unglamorous: normalize every vendor's card to dollars per million tokens split by leg, apply your own measured input/output ratio and cache-hit rate, and recompute quarterly. Vendors move prices more often than teams re-read the cards, and the ranking flips often enough that a stale comparison quietly costs real margin.`,
  },
  {
    n: 28,
    title: 'Vendor price ladders for model APIs',
    category: 'research',
    body: `## Reading the ladder

Every hosted-model vendor publishes a price ladder: a cheap small tier, a mid tier at three to ten times the rate, and a flagship tier whose price defies easy comparison because the capability is not a strict superset. Comparing ladders across providers is therefore two exercises at once — comparing rungs within a ladder, and comparing ladders across vendors whose rungs do not align.

Within a ladder the trade is usually latency and quality per step: the mid tier clears most evaluation suites at a third of the flagship rate, and the cheap tier exists to route the traffic that does not need more. Across providers the useful normalization is a fixed evaluation set and a fixed latency budget; once both are pinned, the dollars-per-quality-point ordering is often very different from the headline ordering, and it moves whenever any vendor revises a tier.

Two structural details deserve attention before committing. Commitment discounts lock a rate in exchange for volume you must then forecast honestly, and the penalty for over-forecasting is paying for usage that never arrives. And tier boundaries interact with rate limits: the price rung you can afford is not always the rung whose quotas will admit your peak traffic, which is how a nominally cheap deployment becomes an expensive outage.`,
  },
  {
    n: 29,
    title: 'Metering granularity in inference billing',
    category: 'research',
    body: `## Why the granularity changes the bill

Two vendors can quote the same dollars-per-million-tokens rate and deliver meaningfully different invoices, because the metering granularity differs. Some count every token including system prompts, repeated prefixes, and tool-call scaffolding; some rebate cached prefixes; some round each request up to a minimum block; some meter by the character and convert at a ratio that quietly favors their counting.

The compounding cases are the ones audits find late. Agent loops re-send growing context on every hop, so a workload that looks like a few million tokens of user text can meter as tens of millions once scaffolding and history ride along. Structured-output retries multiply the output leg when schema validation fails. And batch tiers that meter at submission rather than completion turn a cancelled job into a billable one if the accounting is not watched.

The remediation is measurement on your own traffic: log the metered counts the vendor reports, reconcile them against locally counted tokens, and treat a sustained gap as a vendor-selection input rather than an accounting nuisance. Granularity is a pricing dimension like any other, and it is fully visible only in the reconciliation.`,
  },
  {
    n: 30,
    title: 'Break-even analysis for rented versus owned serving',
    category: 'research',
    body: `## Two curves, one crossing

Rented inference prices linearly with usage: every token carries its unit rate forever, and the invoice scales with success. Owned serving is the opposite shape — silicon, engineering enablement, and resident memory are spent up front, and the marginal expense of the next request trends toward zero. The break-even question is where the two curves cross for a specific workload, and the honest answer moves with every input.

Model size decides whether the device fits the model at all; request volume decides how fast the fixed side amortizes; session lengths decide transport payloads; and the privacy posture of the data can rule the rented side out at any price. A voice feature invoked dozens of times an hour lives at a different point on the chart than a summarizer invoked twice a day over long contexts.

The term teams forget is engineering amortization. Supporting several device classes means maintaining quantized artifacts, tuned kernels, and measured curves for each, and that salary line is genuinely part of the unit economics of the owned side even though no invoice says so. Account for it the way silicon is accounted — spread over projected usage — and re-run the arithmetic quarterly, because rented price ladders and device capabilities both drift fast enough to move a crossing that was computed once at launch.`,
  },
  {
    n: 31,
    title: 'Pricing review call: the inference tier',
    category: 'transcript',
    body: `## Transcript — pricing review

**Finance:** The inference line item tripled quarter over quarter. Before we talk budgets, where is it going?

**Platform:** Usage grew forty percent; the rest is the mid-quarter rate change. Our provider moved the output leg up on the tier we live in, and the commitment discount we signed only covers the input leg.

**Finance:** So the effective rate per million tokens rose while volume also rose. What are the options?

**Platform:** Three. Renegotiate the commitment at the new volume — that buys maybe fifteen percent. Route the traffic that tolerates latency to the batched tier, which discounts the same model at roughly half. Or move the long-context workload to the vendor whose caching rebate actually matches our prefix-heavy pattern.

**Finance:** How fast can you model those?

**Platform:** The normalized comparison is already done — dollars per million tokens split input and output, our own measured ratio and cache-hit rate applied. The ranking shifted after the rate move; the cache-rebate vendor now wins our specific mix even though their headline rate is higher.

**Finance:** Bring the migration plan to next week's review. And put the quarterly re-comparison on the standing calendar — I do not want the next rate letter to be the first time we see it.`,
  },
  {
    n: 32,
    title: 'Office hours: reading an inference invoice',
    category: 'transcript',
    body: `## Transcript — office hours

**Question:** Our invoice is forty percent above what the price card predicted for our volume. Where do I start?

**Answer:** Reconcile the metered counts first. Pull the vendor's reported input and output token totals and compare them to your locally counted tokens for the same window. The usual gaps are system prompts and agent-loop history re-sent on every hop — both meter as input — and schema-retry output that you stopped counting locally the moment validation failed.

**Question:** Suppose the counts agree and the invoice is still high?

**Answer:** Then look at which tier actually served the traffic. Rate limits push requests above quota into a higher-priced tier or a deferred queue, and the invoice line does not say so plainly. Also check the minimum-block rounding: short requests priced per-token on the card are sometimes metered per-block on the invoice.

**Question:** And the fix?

**Answer:** Normalize the card yourself — dollars per million tokens split by leg, your measured input/output ratio, your cache-hit rate — and recompute against the invoice each month. When the two disagree by more than noise, treat granularity and tier behavior as pricing facts and take them into the vendor comparison, not just the headline rate.`,
  },
  {
    n: 33,
    title: 'Retro: the migration between hosted vendors',
    category: 'transcript',
    body: `## Transcript — migration retro

**Facilitator:** We moved the serving tier between providers in six weeks. What worked?

**Lead:** The normalized comparison. We stopped reading headline rates and priced our own traffic — per million tokens, input and output legs, our cache-hit ratio — on both cards. The target's advertised rate was higher; our actual mix came out eighteen percent cheaper. Nobody argued after the spreadsheet had real traffic in it.

**Facilitator:** What hurt?

**Lead:** Metering differences. The old vendor rebated cached prefixes; the new one counted every input token. Our agent loops re-send context on every hop, so the input leg ballooned for the first two weeks until we restructured prompts and moved the loops to the batched tier.

**Ops:** The rate-limit tier was the other surprise. The quota on the tier we could afford did not admit our peak traffic, so the migration briefly cost more in throttled retries than it saved on rates. We negotiated the quota before the cutover completed, but we should have modeled it first.

**Facilitator:** Actions?

**Lead:** Standing monthly reconciliation of metered counts against local counts, and a quarterly re-run of the normalized comparison. Rates move; our ranking of vendors is not a constant.`,
  },
  {
    n: 34,
    title: "Interview: a platform team's serving budget",
    category: 'transcript',
    body: `## Transcript — interview

**Interviewer:** Your product runs on a mix of owned devices and rented capacity. How do you budget the rented side?

**Engineer:** We budget it as a unit price times a forecast, and we audit the unit price monthly. The rate card says dollars per million tokens, but what we actually pay depends on leg split, cache rebates, and which quota tier our peak traffic lands in. We keep a normalized model of all of it.

**Interviewer:** What does the normalization change?

**Engineer:** Vendor ranking, mostly. Two providers with a five percent headline difference can be thirty percent apart on our mix once caching and leg ratios apply — in either direction. We have switched providers twice on granularity grounds alone, without any headline rate changing.

**Interviewer:** And the owned side?

**Engineer:** It is an amortization problem. Enablement engineering for each device class, silicon we have already bought, memory we reserve whether the feature runs or not. We spread those over projected usage, compare the curves, and let the crossing point decide what runs where. We re-draw it quarterly because rented prices drift and device capabilities improve on their own schedule.

**Interviewer:** Any advice for teams starting this?

**Engineer:** Reconcile metered counts from day one. The invoice is a pricing document; read it as closely as the card.`,
  },
  {
    n: 35,
    title: 'Weekly digest: hosted inference price moves',
    category: 'digest',
    body: `## This week in serving prices

Three hosted-inference vendors adjusted their cards this week. One cut the input leg of its mid tier by twelve percent while raising the output leg eight — a net increase for chat-heavy mixes, a net cut for summarization. Another extended its cached-prefix rebate to the small tier, which matters disproportionately for conversational and agent workloads that re-send history on every hop. The third introduced a deferred batch tier at roughly half the headline rate with latency guarantees measured in hours.

The lesson from the week's numbers is that headline comparisons age fast. Two of the three moves changed the effective ranking of vendors for our tracked workload mixes even though the advertised ordering barely moved. Teams that normalize cards monthly — dollars per million tokens split by leg, own cache-hit rate applied, quota tier modeled — saw the flips coming; teams that read only the marketing page will discover them on an invoice.

Also noted: one vendor began metering tool-call scaffolding as output tokens on new contracts. If your agent loops carry structured-output retries, that line item compounds quietly. The reconciliation habit — vendor-metered counts against locally counted tokens — catches exactly this class of change, and this week it would have caught it early.`,
  },
  {
    n: 36,
    title: 'Digest: metering and billing changes worth noting',
    category: 'digest',
    body: `## Billing changes digest

The month's billing-adjacent announcements cluster around metering granularity rather than headline rates. A minimum-block rounding change on short requests lands at one vendor — requests under a threshold now meter as if they were at the threshold, which raises the effective rate for chatty interactive traffic while leaving long requests untouched. Another vendor moved from character-metered to token-metered conversion at a ratio that slightly favors dense scripts.

On the rebate side, cached-prefix discounts broadened at two providers, with one now rebating up to ninety percent of a repeated prefix on mid tiers. For agent loops that re-send growing context every hop, this is the single largest lever on the input leg, and it is now worth restructuring prompts around explicit cache boundaries.

The standing guidance holds: treat the invoice as the ground-truth pricing document. Reconcile reported token counts against local counts monthly, model the quota tier your peak traffic actually occupies, and recompute the normalized per-million comparison whenever any vendor revises a tier. None of this week's changes moved an advertised headline by more than mid-single digits, and every one of them moved someone's effective bill by more than that.`,
  },
  {
    n: 37,
    title: 'Field digest: what teams pay for hosted models',
    category: 'digest',
    body: `## Survey of serving spend

We collected normalized monthly spend from eleven product teams running hosted models in production. The spread is wider than the rate cards suggest: for nominally comparable mid-tier models, effective dollars per million tokens ranged more than threefold across teams, driven almost entirely by mix rather than by negotiation.

The teams on the low end of the range share three habits. They route latency-tolerant traffic to batched tiers, which discount the same model heavily. They structure prompts around cache boundaries so the repeated-prefix rebate applies to most of the input leg. And they re-derive their vendor comparison quarterly on their own traffic, which has twice caused a switch that no headline-rate watcher would have predicted.

The high end of the range is equally instructive. Interactive agent loops that re-send full history on every hop meter the input leg at multiples of the user-visible text. Schema-validation retries quietly double the output leg where error handling is lax. And two teams discovered they were pricing their peak traffic at a quota tier they had never modeled, paying throttled-retry rates for traffic they assumed was on the cheap tier.

The through-line: the unit price is a starting point, and the mix is the multiplier. The teams that measure the multiplier monthly are the ones whose invoices match their forecasts.`,
  },
  {
    n: 38,
    title: 'Quarterly digest: serving economics reading list',
    category: 'digest',
    body: `## The quarter's best writing on serving spend

The strongest piece this quarter is a longitudinal study of price cards across the major hosted-model vendors, tracking effective dollars per million tokens for three canonical workload mixes — interactive chat, document summarization, and agent loops — over eighteen months. Its headline finding: the ranking of vendors permutes roughly quarterly for at least one mix, while advertised orderings move far more slowly. Any team that benchmarks vendors once is optimizing against a stale permutation.

Worth reading alongside it: a practitioner account of migrating between providers in six weeks, which surfaces the metering traps — cached-prefix rebates that do not carry over, tool-call scaffolding newly metered as output, quota tiers that price peak traffic differently than the card implies. The author's reconciliation discipline, vendor-reported counts against local counts every month, caught each discrepancy inside one billing cycle.

On the owned side of the ledger, two good pieces on break-even arithmetic for rented versus owned serving both insist on the term most analyses skip: engineering amortization. Enablement effort per device class is a real recurring line in the unit economics of the owned curve, and both authors show crossings that move materially once it is counted honestly. The collection closes with a measurement digest on admission saturation that pairs well — the owned curve's shape depends on where the knee actually sits.`,
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Filler families — realistic archive bulk on topics away from the fragment
// query. Deterministic committed prose; every family cycles the three kinds.
// None of the filler bodies uses the price/billing vocabulary of the fragment
// query, so they cannot compete on its lexical leg.
// ─────────────────────────────────────────────────────────────────────────────

type FamilySpec = {
  t: string;
  k: SearchCorpusCategory;
  a: string;
  f: [string, string, string];
  w: string;
  r: string;
};

// F1 — local-first sync & CRDTs (n=39..56)
const F1_SPECS: FamilySpec[] = [
  {
    t: 'Merge order independence in collaborative documents',
    k: 'research',
    a: 'A collaborative editor cannot promise its replicas will apply edits in the same order, so the merge function has to be order-independent by construction.',
    f: [
      'We verified convergence on ten thousand randomized edit orderings of a shared document: every replica reached byte-identical state regardless of delivery order, with no coordination beyond the causal metadata attached to each operation.',
      'The cost of that guarantee is metadata growth — each operation carried a 24-byte causal stamp, and a day of heavy editing accumulated roughly two hundred kilobytes of stamps before compaction.',
      'Compaction ran on a five-minute idle timer and cut metadata volume by an order of magnitude without blocking edits; the measurable merge latency penalty was under three milliseconds at the p99.',
    ],
    w: 'Order independence trades state size for coordination freedom: replicas never wait on a leader, but every operation grows heavier until compaction runs.',
    r: 'Treat causal stamps as a lease on history — compact aggressively, verify convergence in CI with randomized order fuzzing, and never let the metadata outlive the operations it describes.',
  },
  {
    t: 'Last-writer-wins registers are a trap for structured data',
    k: 'research',
    a: 'Whole-record last-writer-wins is the cheapest conflict policy to implement and the most expensive one to explain to users after it eats a field.',
    f: [
      "In a field trial of a notes app, concurrent edits to different fields of the same record silently discarded one side's work in eleven percent of offline sessions — LWW resolved the entire record, not the divergent fields.",
      'Moving to per-field LWW with typed registers removed the silent loss entirely; the discard rate for concurrent same-field edits stayed nonzero, as expected, but cross-field loss went to zero.',
      'The per-field variant cost one extra byte per field version and made the conflict UI honest: users could finally be shown which field diverged instead of a whole-record either/or.',
    ],
    w: 'Per-field resolution multiplies register bookkeeping by the field count and forces an explicit type per field; whole-record LWW stays cheaper to store and impossible to reason about.',
    r: 'Ban whole-record LWW anywhere a record has more than one editable field, and give every register a type that says what "concurrent" means for it.',
  },
  {
    t: 'Hybrid logical clocks for offline-first apps',
    k: 'research',
    a: 'Wall clocks lie across devices, Lamport clocks lose interval information, and hybrid logical clocks give you both a sortable timestamp and a causality bound in sixteen bytes.',
    f: [
      'Across a fleet of thirty devices with clock skew up to ninety seconds, HLC ordering never disagreed with the causal order derived from the operation graph, while raw wall timestamps inverted cause and effect in seven percent of cross-device pairs.',
      'The bound matters operationally: an HLC reader can assert that any operation stamped later happened-after everything it has seen, which is exactly the assertion a sync UI needs to promise "you are caught up".',
      'Clock regression on one badly configured laptop stalled its HLC advance but never stalled causality — the counter component carried the ordering while the physical component waited for the wall clock to catch up.',
    ],
    w: 'HLCs cannot order concurrent events (they only bound causality), and they require every hop to carry the clock, which shows up in every payload until compacted.',
    r: 'Pair the HLC with a monotonic counter budget per device, gossip max-seen on every sync, and treat a stalled physical component as a monitoring signal rather than a correctness problem.',
  },
  {
    t: 'Tombstone garbage collection in CRDT stores',
    k: 'research',
    a: 'Deletes in an eventually consistent store are writes that say "absent", and absent-forever needs a collection policy or the store grows without bound.',
    f: [
      'We measured tombstone accumulation in a shared grocery-list CRDT at four kilobytes per hundred deletes before collection — trivial here, but the same ratio in a million-row store was two gigabytes of pure anti-data.',
      "Collection requires a global safe point: every replica must have advanced past the tombstone's causal stamp before anyone may forget it, which in practice means a watermark negotiated during sync handshakes.",
      'Running collection when the watermark stalled (one offline replica) silently violated the invariant and resurrected deleted rows on the stale replica; the fix was refusing collection while any watermark lagged beyond the retention window.',
    ],
    w: 'Aggressive collection shrinks the store but blocks on the slowest replica; conservative retention keeps the store honest but pays storage for ghosts.',
    r: 'Make the watermark a first-class sync artifact, alarm when it lags past the retention window, and test resurrection explicitly — a stale replica re-adding a deleted row is the failure mode nobody sees until Thanksgiving.',
  },
  {
    t: 'Snapshot shipping versus operation logs for warm replicas',
    k: 'research',
    a: 'A new replica can either replay the full operation history or install a snapshot, and the crossover between them is a storage arithmetic problem, not a preference.',
    f: [
      'Replay cost grew linearly with edit history — a two-year shared document took eleven minutes of merge work to reconstruct — while snapshot install was bounded by state size at nine seconds regardless of history.',
      'The crossover for our corpus sat near a hundred thousand operations: below it, replay from the log was cheaper in both bytes and time; above it, the snapshot won by an order of magnitude.',
      'Shipping snapshots every sync would have tripled bandwidth; shipping them only when the log tail exceeded the state size kept steady-state sync at operation granularity with periodic state transfers for cold replicas.',
    ],
    w: 'Logs give perfect incremental sync and unbounded replay cost; snapshots give bounded install and lose per-operation granularity for anything that must replay it.',
    r: 'Keep both: append-only log for steady-state deltas, snapshot when the log tail outgrows the state, and never delete the log range a snapshot depends on until the snapshot is acknowledged everywhere.',
  },
  {
    t: 'Offline edits in a field-data collector',
    k: 'transcript',
    a: 'A transcript of the design review for a field-data collector whose users are offline for days at a time.',
    f: [
      'The field team reported two-day offline stretches as routine and five-day stretches after storms; any sync design that required connectivity within a session was disqualified on arrival.',
      'The review settled on per-field typed registers with HLC stamps, a local queue that survived app restarts, and a sync handshake that negotiated the tombstone watermark before exchanging deltas.',
      'The hardest accepted cost was deferred conflict UI: conflicts surface only when connectivity returns, so the interface had to make "resolved while you were away" legible rather than silent.',
    ],
    w: 'Deferring conflict resolution to reconnect time keeps the field workflow fast and makes the reconciliation moment potentially overwhelming; the UI budget for that moment is the real design constraint.',
    r: 'Log every local decision with its stamp, make reconnection a first-class screen rather than a background surprise, and never resolve a conflict the user has not been shown.',
  },
  {
    t: 'Delta-state sync for mobile fleets',
    k: 'digest',
    a: 'A digest of three production delta-state sync deployments and what their numbers showed.',
    f: [
      'All three deployments reported byte savings between sixty and ninety percent versus full-state sync, with the saving dominated by unchanged-bulk documents where only metadata advanced.',
      'Two of the three hit the same failure mode in month two: a malformed delta applied against the wrong base silently corrupted a partition, caught only because a nightly full-hash comparison still existed.',
      'The third deployment kept the nightly full-hash check and added a base-version assertion to every delta apply, which converted the same corruption class into a loud retry instead of a quiet rot.',
    ],
    w: 'Delta sync converts bandwidth cost into correctness risk; every byte saved is a byte whose absence must be verifiable.',
    r: 'Always assert the base version before applying a delta, keep a periodic full-state hash as the audit of last resort, and treat "delta apply failed" as a normal, retried path rather than an exception.',
  },
  {
    t: 'Row-level replication with SQLite at the edge',
    k: 'research',
    a: 'Replicating at row granularity out of SQLite WAL turns a local database into a sync participant without a server-side schema mirror.',
    f: [
      'Reading changes from the WAL and lifting them into row-level deltas added under four milliseconds of write latency at the p99 on a mid-range phone, against a baseline of unmeasurable local writes.',
      'The schema-mapping problem dissolved by generating the wire records from the table definitions themselves — no server mirror to drift — at the cost of freezing wire compatibility to the migration story of the local schema.',
      'Rebasing a stale replica from a row-level log of a million changes took ninety seconds; the same operation from a snapshot took four, which set the cold-replica policy exactly as the crossover arithmetic predicted.',
    ],
    w: 'Row-level replication ties the wire format to the local schema evolution story and pays a rebase cost that grows with divergence; snapshot fallback bounds it.',
    r: 'Generate the wire records from the schema, version the wire with the migrations, and switch to snapshot install the moment rebase time exceeds it.',
  },
  {
    t: 'Vector clocks versus version vectors in practice',
    k: 'research',
    a: 'Vector clocks order events in distributed systems and version vectors order versions of a thing; conflating the two produces metadata that answers neither question well.',
    f: [
      'Our first implementation shipped vector clocks on document versions and could not answer "have I seen every edit to this document" without a global graph walk — the wrong structure for the question.',
      'Switching to version vectors indexed by replica id made the same question a component-wise comparison, answered in microseconds, and shrank the per-document metadata by a factor of the clock population.',
      'The residual cost was replica-id churn: short-lived client sessions would inflate the vector until id recycling ran, so we bounded ids per document at thirty-two with a merge-and-retire policy.',
    ],
    w: 'Version vectors answer per-object questions cheaply and cannot order arbitrary events; vector clocks do the reverse; neither survives contact with unbounded participant churn without a retirement policy.',
    r: 'Pick the structure that answers the question your UI actually asks, bound the participant set with an explicit retirement rule, and fuzz the comparison logic in CI.',
  },
  {
    t: 'Conflict-free counters and aggregate registers',
    k: 'research',
    a: 'Counters look like the easiest replicated type and become the hardest the moment increments and decrements race.',
    f: [
      "A single-counter register converged to lost updates under concurrent increments — classic last-writer-wins discards the losing side's whole value — while a grow-only counter with a separate shrink register converged exactly under the same workload.",
      'The two-register counter cost two component slots per replica and forced every reader to sum the components, which pushed the summation into the read path where it added microseconds and one recurring off-by-one bug class: reading mid-merge.',
      'Positive-negative counters with a documented read rule (sum components, then apply the local buffer) survived a ten-client fuzz with zero drift against a serial replay oracle.',
    ],
    w: 'Composability of CRDT counters buys convergence at the price of multi-component state and a read rule that every consumer must honor identically.',
    r: 'Never use a plain register for a monotonic quantity, write the read rule once in the type, and fuzz every counter against a serial-execution oracle before shipping it.',
  },
  {
    t: 'Observed-remove sets for tag collections',
    k: 'research',
    a: 'Tags are the canonical add-add, remove-remove racing structure, and the observed-remove set is the canonical answer with a canonical wart.',
    f: [
      'Concurrent add of the same tag from two replicas merged to a single tag as users expect; concurrent add and remove resolved to removed because the remove observed the add — the semantics users accept — and re-add after observation re-added cleanly.',
      'The wart is resurrection through un-observed history: a remove that never saw a later add cannot suppress it, so a replica applying operations out of observation order can surface a tag the user believes deleted.',
      'Bounding the wart required tombstones with causal stamps and a compaction watermark; after compaction, resurrection became impossible past the watermark at the cost of the store growth collection itself manages.',
    ],
    w: 'OR-sets give intuitive-enough semantics with metadata whose growth is governed by the tombstone policy; unbounded tombstones are the slow leak.',
    r: 'Ship tag collections as observed-remove sets with stamped tombstones, compact behind the negotiated watermark, and test the resurrection path explicitly because users will.',
  },
  {
    t: 'Sync handshake design for peer-to-peer fleets',
    k: 'transcript',
    a: 'A transcript of the review that standardized the sync handshake for direct peer-to-peer sessions.',
    f: [
      'The review fixed the handshake to three phases — identity and watermark exchange, causal-range negotiation, then delta stream — after a two-phase design proved unable to negotiate tombstone watermarks without a full round trip of state hashes.',
      'Phase one was pinned at a single round trip with fixed-size headers after measurements showed handshake overhead dominating sessions under two seconds of payload.',
      'The contentious decision was refusing mid-session re-negotiation: a peer that changed its watermark mid-stream forced a restart of the handshake, which the review accepted as the price of a provable session invariant.',
    ],
    w: 'A fixed handshake is auditable and restartable; a renegotiable one is flexible and unprovable — the review chose the invariant over the flexibility.',
    r: 'Keep the handshake at one round trip, restart rather than renegotiate, and assert the negotiated invariants at every phase boundary so a violated session fails loudly at the boundary.',
  },
  {
    t: 'Compaction cadence for replicated operation logs',
    k: 'digest',
    a: 'A digest of measured compaction schedules across four replicated-log deployments.',
    f: [
      'Time-based schedules (hourly) produced the largest peak footprints — logs grew forty percent past their steady-state size between runs — while idle-triggered compaction kept growth within ten percent of steady state on interactive workloads.',
      'Batch workloads inverted the finding: idle triggers never fired during continuous writes, and only a size-threshold trigger kept the log bounded, firing at predictable write volumes instead of unpredictable quiet moments.',
      "Every deployment that compacted without checking snapshot acknowledgements eventually broke a snapshot's dependency on a compacted range; the ones that checked turned the same compaction into a no-op with a loud log line.",
    ],
    w: 'Cadence choice is workload-shaped: interactive workloads want idle triggers, batch wants thresholds, and both want the snapshot-dependency check first.',
    r: 'Run both triggers (idle and size), gate every compaction on snapshot acknowledgements, and log gated no-ops loudly enough that a stalled gate is visible in operations dashboards.',
  },
  {
    t: 'Eventually consistent bounds users can feel',
    k: 'research',
    a: 'Eventual consistency is a liveness promise, not a UX plan; the bound is what users actually experience.',
    f: [
      'We instrumented a three-device fleet and found convergence lag dominated by sync cadence, not merge time: fifteen-second polling produced a p95 cross-device visibility lag of nineteen seconds, while push-triggered sync cut the same bound to under two.',
      'Users rated the two regimes categorically differently in trials — the sub-two-second regime read as "the same document", the twenty-second regime read as "a copy that updates" — at identical correctness guarantees.',
      'The lesson generalized to every surface we measured: consistency bounds are perceptual thresholds, and the engineering target is the threshold, not the guarantee behind it.',
    ],
    w: 'Push-based sync buys perceptual immediacy at the cost of connection management and battery; polling buys simplicity and lag.',
    r: 'Instrument cross-device visibility lag as a user-facing metric, choose the sync trigger from the perceptual threshold you must meet, and never report only the merge-time number to the team.',
  },
  {
    t: 'Field notes: migrating a shared store to typed registers',
    k: 'digest',
    a: 'A digest of a quarter-long migration from opaque blobs to typed replicated registers.',
    f: [
      'The migration shipped behind a dual-write window: both representations were maintained for six weeks while a nightly comparator asserted equality, which caught three semantic divergences before cutover — all in delete semantics, none in add paths.',
      'Post-cutover storage fell twenty-eight percent (typed registers dropped the per-record schema repetition), and conflict resolution code fell from eleven hundred lines of bespoke merging to two hundred lines of type dispatch.',
      'The recurring migration cost was inventory: forty-one register shapes had accumulated undocumented, and fourteen were write-only — nobody read them — so they were dropped rather than migrated.',
    ],
    w: 'Dual-write windows are boring, storage-cheap, and catch exactly the semantic drift that unit tests miss; their cost is calendar time.',
    r: 'Migrate replicated types behind a comparator, drop write-only state instead of migrating it, and budget the calendar for the dual-write window honestly.',
  },
  {
    t: 'Peer discovery on local networks for sync sessions',
    k: 'research',
    a: 'Peer-to-peer sync needs peers, and discovery on chaotic local networks is its own subsystem.',
    f: [
      'Multicast announcement gave sub-second discovery on flat home networks and failed completely on guest and enterprise segments where multicast is suppressed; a mDNS fallback recovered discovery on two of three enterprise networks tested.',
      'A manual pairing code path — six digits, QR-carried — remained the only universal mechanism and became the recovery path of record; every automatic mechanism degraded to it under some network policy.',
      'Battery measurements made announcement frequency a real parameter: five-second announcements cost eleven percent of daily battery on phones versus two percent at thirty seconds, with discovery latency rising accordingly.',
    ],
    w: 'Discovery aggressiveness trades battery and network politeness for time-to-peer; no automatic mechanism is universal, so a manual path is mandatory infrastructure, not a fallback afterthought.',
    r: 'Layer multicast, mDNS, and manual pairing; make the manual path first-class; and tune announcement cadence to the battery envelope of the smallest device in the fleet.',
  },
  {
    t: 'Retro: the sync rewrite that shipped in place',
    k: 'transcript',
    a: 'A transcript of the retrospective for an in-place sync-engine rewrite that never branched.',
    f: [
      'The rewrite shipped as a chain of fifteen reviewable PRs, each maintaining both old and new paths behind a flag, with the flag flipped per-cohort over five weeks — no long-lived branch, no big-bang cutover.',
      'Two PRs were reverted in week two when the nightly comparator caught divergence; both re-landed within a day because the blast radius of each PR was small by construction.',
      "The retro's strongest finding was cultural: review latency, not engineering, set the schedule — the chain waited on reviewers twice as long as on authors, and the fix was reviewer rotation, not more engineers.",
    ],
    w: 'In-place rewrites trade merge-sequence discipline for branch-management simplicity; the discipline is the deliverable.',
    r: 'Flag every stage, keep a comparator between old and new paths the whole way, size PRs to be revertible in a day, and staff review rotation before staffing authorship.',
  },
  {
    t: 'Quarterly digest: local-first reading list',
    k: 'digest',
    a: "A digest of the quarter's notable local-first sync writing.",
    f: [
      'The best engineering piece walked through a production CRDT compaction subsystem end to end — watermark negotiation, snapshot gating, resurrection tests — and published the fuzz harness that found its own worst bug before users did.',
      'A rigorous treatment of hybrid logical clocks covered the clock-regression case most introductions skip, including the monitoring signal you should attach to a stalled physical component.',
      'On the UX side, a field study of consistency bounds linked perceptual thresholds to sync-trigger choices with numbers we have since reproduced on our fleet: the two-second regime reads as shared, the twenty-second regime reads as copied.',
    ],
    w: "The quarter's writing converged on one theme: the hard parts of local-first are garbage collection and perception, not merge mathematics.",
    r: 'Read the compaction piece before designing tombstones, the clock piece before shipping stamps, and the perception study before choosing a sync cadence.',
  },
];

// F2 — on-device retrieval & memory (n=57..74)
const F2_SPECS: FamilySpec[] = [
  {
    t: 'Chunking strategies for on-device corpora',
    k: 'research',
    a: 'How a document is split decides what retrieval can find before any ranking runs.',
    f: [
      'Fixed-size chunks of five hundred words lost boundary information that structure-aware splitting preserved: heading-anchored chunks improved answer-grounding by nineteen percent on our passage-retrieval suite with zero ranking changes.',
      'Overlap of ten percent removed the truncate-a-sentence failure mode at the cost of a larger index — on a two-hundred-document corpus the overlap added roughly nine percent more passages to store and embed.',
      'Situating headers (document title plus passage position) prepended to each chunk measurably helped disambiguation queries: retrieval of "the second measurement section" style requests improved by a third.',
    ],
    w: 'Structure-aware chunking couples the indexer to document formats and costs index size; fixed chunking is format-blind and loses discourse structure.',
    r: 'Split on structure where it exists, fall back to size with overlap where it does not, and always store the situating header — retrieval quality is decided at chunk time as much as at rank time.',
  },
  {
    t: 'Hybrid lexical and vector ranking on small indexes',
    k: 'research',
    a: 'On a two-hundred-document index the lexical and vector legs disagree often enough that fusion policy is the product.',
    f: [
      "Reciprocal-rank fusion with the standard constant outperformed score-normalized fusion on every off-the-shelf metric we tracked, mostly because score normalization let one leg's tail dominate when the other leg's scale shifted.",
      'The lexical leg alone won exact-phrase lookups; the vector leg alone won paraphrase lookups; fused ranking won the mixed suite — and crucially never lost either pure case by more than one rank position.',
      'The index was small enough that exhaustive vector search ran in eleven milliseconds, making approximate indexes pure overhead below roughly fifty thousand passages on our hardware.',
    ],
    w: 'Fusion constants and candidate-pool sizes are the tunables that matter on small indexes; approximate-search machinery is not, until the index grows two orders of magnitude.',
    r: 'Fuse by reciprocal rank, keep the exact-phrase path lexical, and defer approximate vector indexes until measurement says otherwise.',
  },
  {
    t: 'Embedding model swaps and drift in personal archives',
    k: 'research',
    a: 'Swapping the embedding model of a personal archive invalidates the vectors silently unless the pipeline treats the model identity as part of the index.',
    f: [
      'After a model swap, cross-model queries — query embedded with the new model against passages embedded with the old — degraded recall by forty percent while looking perfectly healthy in latency dashboards.',
      'Stamping every passage with the model revision that produced it let the search path refuse mixed comparisons and schedule re-embedding of stale passages incrementally, at thirty passages per idle minute.',
      'The re-embed completed inside a day for a two-hundred-document archive and made mixed-model queries structurally impossible thereafter: the query path embedded with the newest stamp only.',
    ],
    w: 'Model stamps convert silent quality rot into an auditable migration with a visible backlog; without them, drift is invisible until a user says search feels worse.',
    r: 'Stamp vectors with model revision, refuse cross-model comparison outright, and re-embed as a background drain with a visible backlog metric.',
  },
  {
    t: 'Prefix asymmetry in embedding queries and documents',
    k: 'research',
    a: 'Embedding models trained with different prefixes for queries and documents lose measurable recall when the distinction is ignored.',
    f: [
      'Applying the document prefix to queries (or vice versa) cost between six and fourteen percent recall across the three model families we benchmarked, with the loss concentrated exactly where hybrid search needs the vector leg most: paraphrase and zero-shared-word queries.',
      'The asymmetry survived normalization — it is a training artifact, not a scale artifact — so no amount of post-hoc score tuning recovered it.',
      'Enforcing the prefix policy in a single embed helper with an explicit mode parameter eliminated the bug class in our codebase: there is no path that embeds a query without declaring it one.',
    ],
    w: 'Prefix discipline is one function signature away, and every bypass of that function reintroduces a silent single-digit recall tax.',
    r: 'Route every embedding through one helper with a declared mode, and lint for direct model calls the way you lint for raw SQL.',
  },
  {
    t: 'Recall audit harnesses for personal search',
    k: 'research',
    a: 'A personal search index serves one user whose queries drift, so the recall harness has to be runnable daily and honest about silence.',
    f: [
      'We built a harness of two hundred seeded questions with known-answer passages drawn from the actual archive; it runs in four minutes against the local index and gates every retrieval change.',
      'The harness caught a chunking regression that every unit test missed — a splitter change that merged two sections degraded nine questions by five or more rank positions while all tests stayed green.',
      'Cost discipline came from running the harness only on retrieval-affecting paths, detected by dependency graph over the search modules, keeping the daily run under one percent of build minutes.',
    ],
    w: "A recall harness is only honest if its questions track the archive's real content; a synthetic-question harness green-lights regressions with total confidence.",
    r: 'Seed the harness from the real corpus, run it on every retrieval-affecting change, and regenerate its questions when the archive changes shape.',
  },
  {
    t: 'Working memory for long sessions with a local archive',
    k: 'research',
    a: 'Session memory that exceeds the context window has to choose what to keep, and the archive is the natural overflow target.',
    f: [
      'Summarizing older session turns into archive documents — searchable, not in-context — kept answer quality within two percent of full-history sessions while holding context use flat across hundred-turn sessions.',
      'The summarizer ran locally on the small model with a two-hundred-word budget per five turns; longer summaries did not measurably improve retrieval of old facts but did add latency on every compaction.',
      'The failure mode to design for is the question about something just-compacted: retrieval must fire on the summarized document, and the summarizer must preserve named entities verbatim or the retrieval key is lost.',
    ],
    w: "Compaction trades in-context immediacy for searchable durability; the summarizer's entity fidelity is the load-bearing wall.",
    r: 'Cap summaries, preserve entities verbatim, and treat a failed retrieval over just-compacted content as the harness case that must stay green.',
  },
  {
    t: 'Transcript: choosing a chunk size with the team',
    k: 'transcript',
    a: "A transcript of the meeting that fixed the archive's chunk-size policy.",
    f: [
      'The bench lead opened with the retrieval suite: every candidate size between two hundred and eight hundred words was run against the same two hundred seeded questions, and the curve was flat between four and six hundred with cliffs on both sides.',
      'The small end lost whole sections to fragmentation — queries matched fragments too thin to ground answers — while the large end collapsed discourse structure into sludge that the ranker could not dissect.',
      'The room settled on five hundred words with ten percent overlap and heading-aware boundaries, and — the decision that aged best — mandated that the number be re-derived from the harness whenever the corpus doubled.',
    ],
    w: 'Chunk size is an empirical constant of a corpus, not a constant of the universe; the policy is the re-derivation rule, not the number.',
    r: "Pick from the harness curve, write the re-derivation trigger into the config file's comment, and never let the number survive a corpus doubling unexamined.",
  },
  {
    t: 'Digest: passage metadata that earns its bytes',
    k: 'digest',
    a: 'A digest of which passage metadata fields actually changed retrieval outcomes.',
    f: [
      'Situating headers earned their bytes twice over: they improved disambiguation queries and they carried document titles into results whose snippets would otherwise be context-free.',
      'Ordinal and position fields enabled "second section" style lookups and cost four bytes per passage; the digest could not construct a single scenario where they hurt.',
      'Free-text notes fields, by contrast, rotted: three deployments reported notes written once and never maintained, with retrieval occasionally surfacing stale guidance attached to fresh passages — a metadata field that lies is worse than an absent one.',
    ],
    w: 'Every metadata field is a maintenance contract; fields nobody updates become misinformation indexed at full fidelity.',
    r: 'Keep structural metadata (ordinals, headers, model stamps), drop prose metadata nobody maintains, and audit the audit-able fields on the same cadence as the corpus.',
  },
  {
    t: 'Restart-safe indexing pipelines for personal archives',
    k: 'research',
    a: 'An indexer that dies mid-run has to resume without duplicating passages or losing documents, on a phone, unattended.',
    f: [
      'We made passage writes idempotent by deriving passage identifiers deterministically from the document identifier and ordinal, so a resumed run overwrites rather than duplicates.',
      "A mid-run kill during embedding left a measurable window of embedded-null passages; the resume path selected exactly those rows and filled them, and the end-of-run invariant — no null embeddings — became the pipeline's success criterion.",
      'The pipeline refused to report success with any null embedding or any passage whose stored text failed a checksum against the source document, which converted two silent corruption bugs into loud failures.',
    ],
    w: 'Idempotency plus a fail-closed completion invariant turns an interruptible pipeline into a trustworthy one; both are cheap compared to any repair tooling.',
    r: 'Derive identifiers deterministically, resume by invariant rather than by journal, and make the success report a database query, not a log line.',
  },
  {
    t: 'Query expansion from a small personal corpus',
    k: 'research',
    a: 'Personal queries are short, typo-laden, and context-dependent; expansion using the archive itself beats generic expansion.',
    f: [
      "Expanding two-word queries with the archive's own vocabulary — terms co-occurring in the top lexical hits — improved recall at five by twelve percent, while generic thesaurus expansion actively hurt on domain-specific phrasing.",
      'The local small model generated the expansions in ninety milliseconds; a rule-based co-occurrence variant got two-thirds of the gain at one-tenth the latency and no model dependency.',
      'Expansion needed a hard brake: beyond three added terms, precision fell faster than recall rose, and the operating point sat at two added terms for short queries, zero for queries of five words or more.',
    ],
    w: 'Corpus-native expansion is cheap and domain-true but scales poorly as a corpus grows; the co-occurrence tables need rebuilding to stay honest.',
    r: 'Expand only short queries, only from corpus statistics, cap the expansion budget, and re-derive co-occurrence when the corpus doubles.',
  },
  {
    t: 'Snippet selection that shows the answer, not the title',
    k: 'research',
    a: 'The snippet is the retrieval result the user actually reads; selecting it well is a ranking problem in miniature.',
    f: [
      'Selecting the best-matching passage verbatim beat title-plus-truncation layouts in every trial: users found the answer 2.4 seconds faster on average when the snippet carried the matched passage text.',
      'Highlighting query terms inside the snippet improved verification time further, but only when highlights were sparse — whole-paragraph highlighting read as noise and regressed to the unhighlighted baseline.',
      'Snippets that fell back to the document title when the passage was thin (a heading-only chunk) prevented the empty-snippet failure mode that users rated as a broken result rather than a weak one.',
    ],
    w: 'Snippet policy is cheap, user-visible, and entirely post-ranking — the highest-leverage retrieval improvement that touches no index at all.',
    r: 'Show the matched passage, highlight sparsely, fall back to titled context rather than emptiness, and test snippets with users who have never seen the documents.',
  },
  {
    t: 'Interview: running retrieval without a data team',
    k: 'transcript',
    a: 'An interview with a solo operator maintaining retrieval over a personal two-hundred-document archive.',
    f: [
      "The operator's entire retrieval maintenance is a four-minute nightly harness, a null-embedding check, and a re-embed drain after model swaps — three scripts, no dashboards, no team.",
      'Their most-cited lesson: every failure they regretted was silent (stale vectors, mixed-model comparisons, an indexer that skipped documents after an error) until invariants made the failures loud.',
      'The operator rebuilds the index from source roughly twice a year and diffs passage counts as an audit: a drift between source documents and stored passages is their canary for indexer bugs.',
    ],
    w: "Small-scale retrieval fails silently by default; invariants and rebuild-diff audits are the solo operator's substitute for a platform team.",
    r: 'Adopt the three-script discipline: nightly harness, null check, rebuild diff — before adopting any additional retrieval sophistication.',
  },
  {
    t: 'Digest: what breaks when an archive crosses a thousand documents',
    k: 'digest',
    a: 'A digest of scaling notes from personal archives crossing the thousand-document boundary.',
    f: [
      'Index build times crossed ten minutes at roughly a thousand documents on phone hardware, which moved builds from incidental to scheduled — every deployment reported the same inflection within a factor of two.',
      'Retrieval latency stayed flat and dominated by the embedding call; exhaustive vector search at a thousand documents was still forty milliseconds, and the transition to approximate indexes only paid off two orders of magnitude later.',
      'The operational surprise was content drift: corpora that doubled brought vocabulary the chunking and expansion constants had never seen, and both needed re-derivation — the re-derivation triggers written into config comments were the difference between a tune and an incident.',
    ],
    w: 'Crossing a thousand documents changes build scheduling and constant re-derivation, not search architecture; the architecture pressure arrives much later.',
    r: 'Schedule builds, keep exhaustive search until measurement says otherwise, and honor the re-derivation triggers the config comments promise.',
  },
  {
    t: 'Entity-first indexing for names-heavy corpora',
    k: 'research',
    a: 'Archives full of people, projects, and places retrieve differently when entities are first-class index citizens.',
    f: [
      'An entity dictionary built from the corpus (names appearing three or more times) let the lexical leg match entity variants the raw text fragmented — project codenames, initials, transliterations — improving name-bearing queries by a quarter.',
      "The dictionary was cheap to maintain because the corpus is closed: a nightly pass rebuilt it in eight seconds, and no external gazetteer ever stayed in sync with the archive's invented vocabulary.",
      'Over-matching was the failure mode: entities common in the corpus but irrelevant to a query context dragged in whole documents, fixed by requiring entity hits to co-occur with at least one non-entity query term.',
    ],
    w: 'Entity indexing is high-yield on closed vocabularies and needs a co-occurrence brake to avoid entity-dominant false positives.',
    r: 'Build the dictionary from the corpus nightly, index variants, and gate entity-only matches behind a content-term co-occurrence rule.',
  },
  {
    t: 'Transcript: the search feels worse meeting',
    k: 'transcript',
    a: "A transcript of the incident review for a two-week regression nobody's dashboards caught.",
    f: [
      "The regression arrived via a dependency bump: the embedding helper's dependency graph pulled a new model default, queries began embedding with a different revision than stored passages, and recall quietly fell by double digits.",
      'Every latency, availability, and error metric stayed green; the only signal was the human one — "search feels worse" — which the team learned to treat as a pager-worthy report.',
      'The remediation stack: model stamps on every passage (refuse mixed comparisons), a nightly recall harness on real archive questions, and a changelog gate that names the embedding model in every dependency-touching PR.',
    ],
    w: 'Silent quality regressions route around infra dashboards entirely; the countermeasures are invariants, a recall harness, and listening to the single-user pager.',
    r: 'Stamp models, run the nightly harness, gate the dependency changelog, and treat user-reported vagueness as a trigger, not an anecdote.',
  },
  {
    t: 'Digest: retrieval evaluation without ground truth',
    k: 'digest',
    a: 'A digest of approaches to evaluating retrieval when no relevance judgments exist.',
    f: [
      'Pseudo-relevance (assume the top result is relevant and measure stability under perturbation) caught ranking regressions reliably but was blind to systematic failures where ranking was consistently wrong in a stable way.',
      'Click and dwell signals from the single user were high-signal but sparse — a personal archive sees too few queries for statistical confidence, though they were decisive for snippet and layout questions.',
      'The consensus technique was anchor questions: a small hand-curated set with known answers, refreshed as the corpus grows, sacrificing coverage for correctness — and the digest notes every team that skipped them regretted it at their first silent regression.',
    ],
    w: 'Without ground truth, evaluation quality is bounded by anchor-question maintenance; automate everything except the anchors.',
    r: 'Maintain a growing anchor set tied to real corpus content, use perturbation checks for regressions, and spend the human judgment budget only where it is irreplaceable.',
  },
  {
    t: 'Local ranking with learned rerankers on device',
    k: 'research',
    a: 'A small cross-encoder reranker can run on phone-class hardware and buys its complexity back only above a quality bar.',
    f: [
      'A distilled reranker scoring the top twenty candidates improved top-one accuracy by nine percent on the anchor suite at one hundred forty milliseconds per query — usable, but only just, on mid-range hardware.',
      'The gain concentrated exactly where first-stage ranking was weakest: long multi-constraint queries and entity-heavy phrasing; single-word navigational queries gained nothing and paid the latency anyway.',
      'The honest cut was conditional reranking: skip the reranker for queries under three words, run it otherwise, which kept median latency flat while capturing most of the quality gain.',
    ],
    w: 'Rerankers are a latency-for-quality trade whose value is query-shaped; unconditional deployment pays the tax on the queries that need it least.',
    r: 'Gate reranking on query shape, benchmark on anchors, and re-measure the cut point whenever the model or hardware changes.',
  },
  {
    t: 'Digest: on-device retrieval reading list',
    k: 'digest',
    a: "A digest of the quarter's best writing on personal-scale retrieval.",
    f: [
      'The standout piece is an end-to-end treatment of restart-safe indexing — deterministic passage identifiers, resume-by-invariant, fail-closed completion — with the incident narrative that motivated each property.',
      'A close second covers embedding-model lifecycle: stamps, incremental re-embedding drains, and the cross-model recall collapse that silent swaps cause, with numbers we reproduced on our own archive.',
      'On evaluation, the anchor-question methodology piece is the one to hand a new team: it is short, honest about coverage limits, and includes the harness skeleton that makes the discipline cheap.',
    ],
    w: "The quarter's theme is invariants over intelligence: the best systems earned trust by refusing to be silently wrong, not by ranking cleverer.",
    r: 'Read the indexing piece first, adopt the model-stamp discipline immediately, and steal the anchor-harness skeleton wholesale.',
  },
];

// F3 — agent orchestration patterns (n=75..92)
const F3_SPECS: FamilySpec[] = [
  {
    t: 'Tool-calling loops with bounded retries',
    k: 'research',
    a: 'An agent that calls tools needs a stopping story more than it needs a cleverness story.',
    f: [
      'We audited three months of production agent traces and found every runaway loop had the same shape: a failing tool, an optimistic retry, and no global budget — the fix was a per-run attempt ceiling, not smarter prompting.',
      'Exponential backoff with jitter on retriable failures cut duplicate tool traffic by seventy percent without affecting success rates; the untuned variant had been retrying into the same rate limit in tight cycles.',
      'Non-retriable failures needed explicit classification: treating a validation rejection as retriable burned the whole budget re-asking a question the tool would always refuse.',
    ],
    w: 'Retry budgets trade tail latency for cost ceilings; backoff policy trades speed for politeness toward the failing dependency.',
    r: 'Cap attempts per run, classify failures as retriable or structural before the second attempt, and export the exhausted-budget rate as a first-class metric.',
  },
  {
    t: 'Planning loops that survive tool failures',
    k: 'research',
    a: 'A plan is a hypothesis; a durable agent re-plans when the world disagrees with it.',
    f: [
      'Agents that committed to a static plan abandoned runs on first tool failure; agents that re-planned from observed state completed eighty percent of the tasks the static planners abandoned, at a thirty percent step overhead.',
      'Re-planning needed a state ledger — every tool result appended to a running observation log — or the re-planner re-issued calls whose results it had already received.',
      'The failure mode of eager re-planning was thrash: two consecutive re-plans on transient errors produced oscillating plans, fixed by requiring two consistent observations before abandoning a plan branch.',
    ],
    w: 'Re-planning buys resilience at the price of step overhead and thrash risk; the damping rule is the difference between resilient and erratic.',
    r: 'Log every observation, re-plan from the ledger not from memory, and damp re-plans so transient noise cannot steer the run.',
  },
  {
    t: 'Structured output validation as an agent boundary',
    k: 'research',
    a: 'Every tool result crossing into agent context is a parse of untrusted input, and schema validation is the boundary that keeps the loop sane.',
    f: [
      "Tool outputs validated against declared schemas before entering context eliminated an entire class of downstream failures where a malformed response silently truncated an agent's reasoning about its own progress.",
      'Validation failures routed to a repair path — one re-ask with the validation error appended — recovered sixty percent of malformed outputs; the rest failed loudly with the schema violation attached, which made debugging tractable.',
      'The schema registry doubled as documentation: tool adoption time for new agent authors fell measurably once schemas were the contract both sides programmed against.',
    ],
    w: 'Validation adds a serialization boundary and pays for it with debuggability; unvalidated context is cheaper until the first silent truncation.',
    r: 'Validate at the boundary, allow exactly one repair attempt, and fail with the violation attached rather than passing garbage downstream.',
  },
  {
    t: 'Transcript: designing the agent harness contract',
    k: 'transcript',
    a: 'A transcript of the review that fixed the contract between agent logic and its harness.',
    f: [
      'The review separated concerns into three layers — model calls, tool execution, run bookkeeping — after a monolithic harness made every logging change a behavior change.',
      'The contract pinned: the agent sees observations only through the ledger, tools see requests only through validated schemas, and the harness owns every decision about retries, budgets, and cancellation.',
      'The contentious clause was observability: every boundary crossing emits a structured event, agreed only after the incident review showed the team had spent more time reconstructing runs than fixing them.',
    ],
    w: 'A pinned harness contract converts agent development from archaeology to engineering; the cost is ceremony at every boundary.',
    r: 'Write the three-layer contract down, emit structured events at every crossing, and let the harness own everything the agent should not decide mid-flight.',
  },
  {
    t: 'Cancellation semantics for long-running agent work',
    k: 'research',
    a: 'Users cancel; agents must stop, and "stop" has to mean something at every layer.',
    f: [
      'Without cancellation propagation, aborted runs left tool executions completing in the background — visible as zombie writes that explained a full third of support tickets about "actions I did not ask for".',
      'Cooperative cancellation checked between steps was insufficient for long tool calls; adding abort signals into tool execution itself cut cancellation latency from minutes to under a second.',
      'Post-cancellation state needed explicit policy: partial results either committed atomically per step or discarded with the run, and the ledger recorded which, so downstream readers never saw half-finished reasoning presented as finished.',
    ],
    w: 'Cancellation correctness is a consistency property, not a UI nicety; every layer that can block must participate or zombies escape.',
    r: 'Thread abort signals to the innermost blocking call, define partial-result policy per step, and record cancellation in the ledger as a first-class outcome.',
  },
  {
    t: 'Digest: agent observability that answered questions',
    k: 'digest',
    a: 'A digest of observability practices that actually shortened agent debugging sessions.',
    f: [
      'The single highest-yield event was the boundary-crossing log — request, response, schema verdict, latency, for every tool call — which let engineers reconstruct any run without replaying it.',
      'Token and step counters per run turned "it got slow" into "step nine re-planned four times", the difference between a tuning session and a shrug.',
      'Teams that logged only model traffic (skipping tool boundaries) consistently misdiagnosed latency as model slowness; tool time dominated in two of three deployments audited.',
    ],
    w: 'Observability at boundaries beats observability at endpoints; the boundaries are where agents actually go wrong.',
    r: 'Emit structured events at every boundary, count steps and turns per run, and audit any diagnosis made without tool-boundary data with suspicion.',
  },
  {
    t: 'Multi-agent handoffs with explicit contracts',
    k: 'research',
    a: 'Splitting work across specialized agents fails at the handoffs unless the handoff is a typed contract.',
    f: [
      'Handoffs as free-form prose produced a twenty percent task-completion gap versus typed handoff payloads (goal, constraints, completed-work ledger, open questions), entirely attributable to information the prose forgot to carry.',
      'Specialized agents with narrow toolsets outperformed generalists on their domains by wide margins, but only when the handoff contract preserved the ledger — otherwise each specialist re-derived, and re-paid for, context.',
      'The handoff schema version became the compatibility boundary: deploying a new specialist required bumping the contract version and keeping one release of dual acceptance, mirroring any other API rollout.',
    ],
    w: 'Typed handoffs make multi-agent systems debuggable and versionable at the cost of schema ceremony per specialization.',
    r: 'Type the handoff payload, carry the ledger, version the contract, and roll specialists out like any other API change.',
  },
  {
    t: 'Budget-aware routing between model tiers',
    k: 'research',
    a: 'Routing tasks to the cheapest model that clears the quality bar is an agent-harness responsibility, not a model property.',
    f: [
      'A two-tier router — cheap model first, escalate on self-reported uncertainty verified by a validator — matched flagship-only quality on our task suite at forty percent of the spend.',
      'Escalation needed a machine-checkable trigger: self-reported confidence alone was gamed by the cheap model; a validator checking output against task schema and constraints escalated reliably.',
      "The router's telemetry became the product: per-task-tier histograms showed three task families that never needed the flagship and two that always did, which reshaped the task catalog itself.",
    ],
    w: "Routing trades a validator's maintenance for a standing spend cut, and misroutes surface as quality regressions unless the validator is honest.",
    r: 'Route cheap-first with validator-triggered escalation, histogram the outcomes, and treat the routing table as a product surface with its own review cycle.',
  },
  {
    t: 'Context hygiene for long agent sessions',
    k: 'research',
    a: 'Long sessions rot from context accretion before they rot from anything else; hygiene is a scheduled activity, not an emergency measure.',
    f: [
      'Sessions that compacted tool results to summaries after ten minutes of age ran three times longer before quality regression, with no measurable loss on tasks whose inputs were summarized.',
      'Verbatim retention was necessary for exactly two categories — validation errors and ledger entries — everything else survived summarization; the hygiene policy wrote itself once the categories were explicit.',
      'The strongest predictor of session death was context share of stale tool output: above sixty percent stale share, subsequent task success fell off a cliff, which made stale-share a pager metric.',
    ],
    w: 'Compaction trades fidelity for session longevity; the two verbatim categories mark exactly where fidelity is load-bearing.',
    r: 'Compact aged tool results on a schedule, keep validation errors and the ledger verbatim, and alarm on stale-share before the cliff.',
  },
  {
    t: 'Interview: one operator, twelve specialist agents',
    k: 'transcript',
    a: 'An interview with an operator running a fleet of twelve narrow agents on personal infrastructure.',
    f: [
      "Every specialist is deliberately narrow — one job, three to five tools, a one-page contract — and the operator credits the narrowness with the fleet's uptime: each agent is comprehensible in a single sitting.",
      'Handoffs run through a shared ledger format the operator admits is "just a typed struct", which is precisely why twelve agents interoperate without integration work.',
      "The operator's maintenance rhythm is a weekly twenty-minute review of boundary-event logs per agent, which they describe as the entire management overhead.",
    ],
    w: 'Narrow agents with typed handoffs trade the glamour of generality for operability that one person can actually sustain.',
    r: "Keep agents narrow enough to read in one sitting, share one ledger format, and budget the weekly log review as the fleet's real subscription fee.",
  },
  {
    t: 'Digest: failure taxonomies from production agent traces',
    k: 'digest',
    a: 'A digest of three published failure taxonomies from production agent deployments.',
    f: [
      'All three taxonomies converge on the same top class — tool-result misinterpretation, where the agent reasoned correctly from a misread result — which none of the three caught with tests and all three caught with boundary-event review.',
      'Second place: stale-context errors, where the agent acted on superseded state; the taxonomies agree the antidote is ledger-driven re-planning rather than fresher prompting.',
      'Third: budget exhaustion masquerading as task failure, where the run hit an attempt ceiling and downstream consumers treated the truncation as a delivered answer — a contract bug, not a model bug.',
    ],
    w: 'Production agent failures cluster at boundaries and contracts, not at model capability; taxonomies are useful exactly insofar as they redirect attention there.',
    r: 'Review boundary events weekly, ledger the state, and make budget exhaustion a loud, typed outcome rather than a quiet short answer.',
  },
  {
    t: 'Deterministic replay for agent debugging',
    k: 'research',
    a: 'Replaying an agent run deterministically turns "what happened" from archaeology into a test.',
    f: [
      'Recording every model response and tool result by identifier let the harness replay any run without live model or tool calls — replay reproduced a flaky failure on the ninth iteration that live debugging had chased for a week.',
      'Replay required the harness to route all nondeterminism through recorded sources: temperature-sampled model output, tool responses, even clock reads; anything bypassing the recording seam diverged silently.',
      'Replayed runs became regression tests directly: the recorded ledger of a fixed bug re-ran against every harness change thereafter, converting incident history into a suite.',
    ],
    w: 'Deterministic replay costs a recording seam through all nondeterminism and pays it back the first time a flake becomes a test.',
    r: 'Route every nondeterministic input through the recording seam, replay before debugging live, and promote fixed incidents into the regression suite.',
  },
  {
    t: 'Tool schemas as the security boundary',
    k: 'research',
    a: "An agent's tools are its capabilities; the schema registry is therefore a capability system if you treat it like one.",
    f: [
      'Auditing tool schemas by privilege — read-only, mutating, side-effecting-beyond-system — surfaced three tools whose schemas granted write shapes no agent legitimately needed; narrowing the schemas shrank the attack surface with zero functionality loss.',
      'Input constraints in the schema (bounded lengths, enumerated values, typed identifiers) were the cheapest abuse-prevention available: every prompt-level guard the team had written was bypassable in a way its schema constraint was not.',
      'The registry review became a release gate: schema changes to privileged tools required a second reviewer, exactly like production database migrations.',
    ],
    w: 'Schemas are load-bearing security documents, and treating them as serialization boilerplate is how agents inherit capabilities nobody intended.',
    r: 'Review tool schemas like migrations, constrain inputs at the schema not the prompt, and privilege-tag every tool in the registry.',
  },
  {
    t: 'Transcript: the escalation policy argument',
    k: 'transcript',
    a: 'A transcript of the argument — and settlement — over when agents may escalate to humans.',
    f: [
      'One side argued for confidence thresholds; the other for task-criticality gating; the settlement used both — low-confidence on low-criticality tasks self-resolves with a validator, while any uncertainty on the critical path pages a human.',
      'The reviewed incidents supported the settlement: every regretted escalation was low-criticality noise, and every regretted non-escalation was a critical-path error the validator had marked uncertain.',
      'The policy shipped as a two-axis matrix in the harness config, with the axes defined per task family at catalog time rather than decided mid-run.',
    ],
    w: 'Escalation policy decided mid-run is vibes; decided at catalog time it is an operable matrix that humans can actually staff.',
    r: 'Define criticality and confidence axes per task family up front, encode the matrix in config, and review the regret ledger quarterly.',
  },
  {
    t: 'Digest: agent harness reading list',
    k: 'digest',
    a: "A digest of the quarter's essential writing on agent harness engineering.",
    f: [
      'The harness-contract piece — three layers, boundary events, ledger-mediated observation — remains the single best architecture document in the genre and has aged into a de facto standard among the teams we track.',
      'The deterministic-replay paper converted its readers: every team that adopted the recording seam reported incident-to-test conversion within a month, and none went back to live-only debugging.',
      "On the operational side, the budget-exhaustion-as-typed-outcome pattern from the failure taxonomies closed the quarter's nastiest contract bug class and deserves the migration effort it costs.",
    ],
    w: 'The genre converged on harness discipline over model capability; the reading order barely matters, the adoption order does.',
    r: 'Start with the harness contract, add the replay seam, then close the budget-exhaustion contract bug — in that order.',
  },
];

// three further F3 entries (keeps the family at 18)
const F3_EXTRA: FamilySpec[] = [
  {
    t: 'Timeout budgets across nested tool calls',
    k: 'research',
    a: 'A run-wide timeout is only as real as the innermost blocking call that ignores it.',
    f: [
      'We traced a run whose outer sixty-second budget expired while an inner HTTP call blocked for four minutes — the budget existed, the participation did not, and the run reported as hung rather than cancelled.',
      'Threading deadline propagation into every nested call converted the same scenario into a clean cancellation at the budget boundary, with the in-flight tool receiving an abort signal it honored within two hundred milliseconds.',
      'Deadline budgets also reshaped tool design: tools that could not honor deadlines were rebuilt as resumable steps, so a budget expiry mid-tool left durable partial state the next run could adopt instead of garbage.',
    ],
    w: 'Deadlines only work when every blocking layer participates; resumable tools turn expiry from loss into deferral.',
    r: 'Propagate deadlines into the innermost calls, make long tools resumable, and treat an expired-but-blocking call as a harness bug, not a slow dependency.',
  },
  {
    t: 'Evaluating agents with task suites that resist gaming',
    k: 'research',
    a: 'Agent evaluation suites rot into victory laps unless the tasks resist the shortcuts agents learn first.',
    f: [
      'Our first suite fell to a lookup shortcut: three tasks were solvable from the task text alone without tool use, and routing-model optimizations quietly learned to skip the tools entirely while scores rose.',
      'Hardening required adversarial task review — each task annotated with its shortcut surface and at least one forbidden-path check — after which score increases tracked genuine capability for two consecutive quarters.',
      'The suite grew a canary set of tasks with deliberately boring correct answers, defeating reward-hacking patterns that favored impressive-looking wrong answers.',
    ],
    w: 'A suite is only as honest as its shortcut audit; unaudited scores measure optimization pressure, not capability.',
    r: 'Audit every task for shortcuts, add forbidden-path checks, keep boring-answer canaries, and re-audit on the same cadence as the models change.',
  },
  {
    t: 'Transcript: onboarding a new specialist agent',
    k: 'transcript',
    a: 'A transcript of the fastest specialist onboarding in the fleet, and what made it fast.',
    f: [
      'The new specialist was cloned from the narrowest existing template — one job, four tools, the standard ledger contract — and its first task ran within an hour of scaffold generation.',
      'The onboarding checklist had exactly three gates: schema review against the registry, boundary-event smoke run, and a replay of the standard failure fixtures; everything else was deliberately not required.',
      'The retrospective credited the typed handoff contract: the specialist interoperated on day one because nothing about interoperation was negotiated per-agent.',
    ],
    w: 'Fast onboarding is template discipline plus three gates; every discretionary step removed from onboarding was a step that had never caught anything.',
    r: 'Clone the narrowest template, keep the three gates, and resist onboarding ceremony that has never caught a bug.',
  },
];
F3_SPECS.push(...F3_EXTRA);

// F4 — evaluation harnesses & regression gates (n=93..110)
const F4_SPECS: FamilySpec[] = [
  {
    t: 'Golden-output tests and when they rot',
    k: 'research',
    a: 'Golden files catch regressions perfectly until the system legitimately changes and the goldens block progress instead.',
    f: [
      'Our golden suite for a formatting pipeline rotted in lockstep with timezone-dependent output: a golden regenerated in one locale failed in another, and the team learned to regenerate from a pinned locale harness or not at all.',
      "Goldens survived best when they froze the smallest interesting unit — a single transform's input-output pair — rather than end-to-end documents; whole-output goldens changed on every unrelated improvement.",
      'The durable pattern was golden-plus-invariant: the frozen output also had to satisfy asserted structural invariants (parseable, contains N sections), so legitimate changes that kept invariants prompted review, not blanket regeneration.',
    ],
    w: 'Goldens trade sensitivity for churn; scoped tightly and paired with invariants they stay honest for years.',
    r: 'Freeze minimal units, pin the regeneration environment, and pair every golden with structural invariants so regeneration is a reviewed decision.',
  },
  {
    t: 'Mutation testing as a review gate',
    k: 'research',
    a: 'Coverage says a suite executed a line; mutation testing says the suite would notice the line being wrong.',
    f: [
      'On our search-ranking module, line coverage read ninety-four percent while mutation survival read thirty-one percent — a third of behavior changes passed the suite undetected, concentrated in threshold and boundary logic.',
      'The highest-value mutants survived in error-handling paths: swallowed exceptions and default-value fallbacks that no test distinguished from correct behavior.',
      "We promoted mutation runs to a weekly gate scoped to ranking-critical modules only; whole-repo mutation runs were too slow to be anyone's habit, and a gate nobody runs protects nothing.",
    ],
    w: 'Mutation testing costs runtime proportional to its scope; scoped to the modules whose correctness is the product, it is the cheapest honesty available.',
    r: 'Run mutation weekly on ranking-critical modules, treat surviving boundary mutants as bugs, and never quote line coverage without a survival number next to it.',
  },
  {
    t: 'Snapshot fuzzing for parser pipelines',
    k: 'research',
    a: 'Parsers fail on inputs, so the harness should be generating adversarial inputs rather than waiting for production to volunteer them.',
    f: [
      'A structure-aware fuzzer over the document grammar found eleven parser crashes in a week, every one of them unreachable through the curated corpus the unit tests used.',
      'Grammar-aware generation beat byte-flip fuzzing by an order of magnitude in interesting inputs: valid structure with hostile content, rather than random bytes rejected at the door.',
      "Each crash minimized to a regression case within minutes by the fuzzer's own reducer, which converted a discovery into a landed test before the memory of the bug faded.",
    ],
    w: 'Fuzzing costs compute and pays in found-classes-of-bug; curated corpora alone sample only the inputs you already imagined.',
    r: 'Fuzz with grammar awareness, minimize every finding automatically, and land each reduced case before touching anything else.',
  },
  {
    t: 'Transcript: choosing what the CI gate actually gates',
    k: 'transcript',
    a: 'A transcript of the meeting that shrank a failing CI gate from forty minutes to nine.',
    f: [
      'The audit found eleven minutes of the gate re-verifying unchanged fixtures and six minutes of environment spin-up per shard; both vanished behind content-addressed fixture caching and a warm pool.',
      "The room then cut the suite itself: three test families that had never failed in a year of history moved to a nightly lane, over objections that dissolved when the objection's own author could not name a failure case.",
      "The gate kept its fail-closed posture: anything that would block release stayed in the nine-minute lane, and the nightly lane's failures still paged, just before release rather than at it.",
    ],
    w: 'Gate time is attention budget; every minute of ceremony on unchanged code is a minute unavailable for the change under review.',
    r: 'Cache what content-addresses cleanly, demote never-failing families to nightly, and keep the release-blocking lane small enough to actually run.',
  },
  {
    t: 'Digest: regression suites that survived rewrites',
    k: 'digest',
    a: 'A digest of what three long-lived regression suites did that their rewritten siblings did not.',
    f: [
      'The survivors tested behavior contracts — inputs to observable outcomes — while the casualties tested implementation structure and died with the first refactor.',
      'All three survivors shared a harness seam: the suite ran against the same public entry points production used, so no rewrite could invalidate the suite without invalidating production callers.',
      'The survivors also versioned their fixtures: when the data model evolved, fixtures migrated by script rather than by regeneration, preserving the exact historical cases that had once been bugs.',
    ],
    w: 'Suite longevity is a property of what the tests bind to; bind to contracts and seams, and rewrites inherit the suite as an asset.',
    r: 'Test through public seams, version fixtures with migration scripts, and treat a suite that dies on refactor as a suite that was never testing behavior.',
  },
  {
    t: 'Load-shape realism in performance harnesses',
    k: 'research',
    a: 'A performance harness that replays the wrong load shape optimizes the wrong system with great precision.',
    f: [
      'Our first load harness used uniform request mixtures and declared victory at numbers production immediately contradicted; the real traffic was burst-dominated, and the p99 lived entirely inside the bursts.',
      'Modeling the burst distribution from production traces — arrival correlation, not just rate — reproduced the p99 within eight percent and made the harness predictive for capacity decisions.',
      "The residual gap traced to warm-up state: production served a mixture of cold and warm paths the harness's steady-state warmup erased; injecting cold-start frequency from trace data closed most of it.",
    ],
    w: 'Realism costs trace plumbing; synthetic-shape harnesses are cheaper and answer questions nobody asked.',
    r: 'Replay arrival correlation from real traces, inject measured cold-start frequency, and distrust any p99 from a uniform-rate harness.',
  },
  {
    t: 'Property-based testing for state machines',
    k: 'research',
    a: 'State machines fail on operation sequences, and property-based testing generates sequences no example-based suite would think to write.',
    f: [
      'Property tests over our sync state machine found a divergent state reachable only through a nine-step sequence of interleaved sync and edit events — a sequence no hand-written case contained and no code review spotted.',
      'Shrinking reduced the discovery to a three-step minimal case that then sat in the regression suite forever, at which point the original nine-step horror was irrelevant.',
      'The properties that earned their keep were invariants rather than postconditions: state reachability bounds, ledger monotonicity, and convergence-under-reordering — each cheap to state and expensive to satisfy accidentally.',
    ],
    w: 'Property testing trades deterministic cases for generated coverage of sequence space; the invariants are where the design work lives.',
    r: 'State invariants first, generated sequences second, shrunk cases into the suite third — and always shrink, because the unshrunk failure is a rumor.',
  },
  {
    t: 'Flaky-test quarantine that actually ends',
    k: 'research',
    a: 'Quarantine without a debt policy is deletion with extra steps; flaky tests either get fixed on a clock or they are gone.',
    f: [
      'We measured our quarantine lane and found a median stay of four months — the lane had become where tests went to be forgotten, and three of its long-term residents masked real intermittent bugs.',
      'The policy that worked was blunt: two weeks in quarantine, then fix or delete, with deletion requiring a one-paragraph justification that went into the commit; quarantine shrank from forty-one residents to six within a quarter.',
      "The deleted tests' justifications became the roadmap: five of them named infrastructure nondeterminism that, once written down as a debt item, got fixed and allowed two tests to return from the dead.",
    ],
    w: 'Quarantine is credit; without a repayment clock it becomes a landfill where intermittent bugs hide in plain sight.',
    r: 'Time-box quarantine at two weeks, require written justification for deletion, and mine those justifications as the infrastructure debt list.',
  },
  {
    t: 'Interview: the one-person regression wall',
    k: 'transcript',
    a: 'An interview with a maintainer whose nine-minute personal CI wall has guarded a solo project for three years.',
    f: [
      'The wall runs exactly what a release needs — build, the behavior suite, the two performance canaries — and nothing else, because a solo maintainer cannot subsidize ceremony.',
      'Every test on the wall has a stated failure-action comment: what to do when it fails; tests without an actionable failure mode never made the cut and never got missed.',
      "The maintainer attributes the wall's longevity to the comment discipline: three years of changes arrived with their failure-action written first, which is also why the wall never grew a ceremonial lane.",
    ],
    w: 'A gate scaled to its maintainer is a gate that survives; gates scaled to imaginary teams decay into bypassed rituals.',
    r: 'Cap the wall at what you will actually run, write the failure action before the test, and let every other check live in a lane you visit on purpose.',
  },
  {
    t: 'Digest: canary deployments for search quality',
    k: 'digest',
    a: 'A digest of canary practice where the deploy artifact is a ranking change, not a binary.',
    f: [
      'The teams that shipped ranking changes safely canaried on anchor-question suites rather than live traffic — a fixed, owned, answer-known workload — because live-traffic quality signals arrive too late to be a canary.',
      'Canary math carried over intact: small exposure, a quality-diff threshold, automatic rollback; the only adaptation was defining the quality diff over anchor-suite score deltas instead of error rates.',
      "One deployment's rollback fired correctly on an anchor regression that live metrics never saw — vindicating the whole scheme — and postmortem showed the regression would have reached full traffic an hour later under the old regime.",
    ],
    w: 'Quality canaries need owned workloads with known answers; production traffic can only confirm what the anchors already caught.',
    r: 'Canary ranking changes against an anchor suite with an automatic rollback threshold, and treat live metrics as the audit, not the tripwire.',
  },
  {
    t: 'Contract tests at module seams',
    k: 'research',
    a: "Module seams deserve their own tests — not the modules' internals and not the end-to-end suite's leftovers.",
    f: [
      'Contract tests pinned to the seam between our indexing and ranking layers caught a serialization drift the same afternoon it was introduced; the end-to-end suite would have caught it a week later as a mysterious quality dip.',
      'The seam tests run in seconds because they exercise two modules and a schema, not the system; they ran on every commit while the end-to-end lane ran nightly.',
      'When the wire format changed deliberately, the seam tests were the migration checklist: updating them enumerated every consumer, which no changelog had ever managed.',
    ],
    w: 'Seam tests buy failure locality — the diff that breaks them is the diff that broke them — for the price of maintaining a schema-level test layer.',
    r: 'Test every seam against its schema contract, run seam tests on every commit, and use them as the migration checklist when contracts change.',
  },
  {
    t: 'Test data that lies less than production',
    k: 'research',
    a: 'Test fixtures full of tidy data certify a system for a tidier world than the one that ships.',
    f: [
      'Our fixtures were so clean that the first genuinely malformed production document — legal, but weird — crashed an ingest path with one hundred percent fixture coverage of its module.',
      'We started mining fixtures from redacted production anomalies: one weird document per class of weirdness, committed with the bug it once caused, and the anomaly library became the most valuable fixture directory in the repo.',
      'Synthetic dirt had to be disciplined: generated noise either stayed below the interesting threshold or exceeded it into nonsense; mined anomalies hit the interesting band by construction.',
    ],
    w: 'Mined anomalies cost curation and redaction effort; synthetic tidiness costs nothing and certifies nothing.',
    r: 'Mine one fixture per anomaly class from production, redact rigorously, and treat the anomaly library as the fixture collection that actually earns its commits.',
  },
  {
    t: 'Digest: evaluation infrastructure reading list',
    k: 'digest',
    a: "A digest of the quarter's writing on evaluation harnesses worth adopting.",
    f: [
      'The mutation-gate piece — weekly, scoped to ranking-critical modules — is the clearest cost-benefit argument in the genre and includes the scoping heuristic that makes the runtime affordable.',
      'The property-testing-for-state-machines article pairs well with the sync-convergence fuzzing write-up: together they cover invariant design for eventually consistent systems end to end.',
      'On the operations side, the quarantine-timebox policy piece is short, blunt, and already spreading: two weeks, then fix or delete, with written justifications mined as debt.',
    ],
    w: "The genre's best writing is about gates people actually run, not gates that impress on paper.",
    r: 'Adopt the mutation scope first, the quarantine clock second, and read the invariants piece before your next state machine.',
  },
  {
    t: 'Performance bisection harnesses',
    k: 'research',
    a: 'When a regression lands somewhere in a week of commits, the harness should bisect, not the engineer.',
    f: [
      'We wired the performance canary into an automated bisection that ran candidate commits overnight; the mean time-to-culprit fell from three engineer-days to eleven machine-hours.',
      'Bisection required the harness itself to be variance-bounded — a noisy canary mis-bisects confidently — so the harness gained a self-check that refused to bisect when its own control run exceeded variance thresholds.',
      'The self-check saved the scheme once in month two: a flaky canary would have bisected to an innocent commit, and the refusal turned it into a harness bug report instead of a false accusation.',
    ],
    w: "Automated bisection is only as trustworthy as the canary's variance discipline; a confident wrong answer is worse than no answer.",
    r: 'Bisect by machine, but gate every bisection behind a canary self-check that would rather refuse than guess.',
  },
  {
    t: 'Transcript: retiring a test suite nobody trusted',
    k: 'transcript',
    a: 'A transcript of the meeting that deleted a forty-minute suite and slept well afterward.',
    f: [
      'The suite in question had not failed in fourteen months, its runtime was skipped by every engineer under deadline, and its one recent red was a fixture-locale artifact that two people could even interpret.',
      'The room worked the failure-history: zero true positives in a year, three false positives, median skip rate eighty percent — a suite that is skipped is not gating anything, it is decorating the CI menu.',
      'The retirement kept a nine-test core whose failure-actions were still real, moved two families to nightly with paging, and deleted the rest with written justifications, and nobody in the room could name what protection was lost.',
    ],
    w: "Trust is a suite's only currency; an untrusted suite costs runtime and protects nothing.",
    r: 'Audit by failure-history and skip-rate, keep only tests with real failure-actions, and delete the decoration with written reasons.',
  },
  {
    t: 'Deterministic clocks and seeds in test harnesses',
    k: 'research',
    a: 'Nondeterministic tests fail randomly, and randomly failing trains get ignored right up until they carry a real bug.',
    f: [
      'Injecting a deterministic clock and seed source into the harness seam eliminated eighty percent of our flaky-test intake at a stroke; the rest were genuine concurrency bugs the flakiness had been faithfully reporting.',
      'The discipline required that production code never read wall time or randomness directly — only through injectable providers — which sounded invasive and turned out to be a two-day refactor with a lint rule holding the line.',
      "Determinism transformed debugging as a side effect: failing runs replayed identically, which meant the fuzzer's shrinker and the engineers saw the same failure, every time.",
    ],
    w: 'Determinism costs an injection seam and buys reproducibility, which is the substrate every other testing practice stands on.',
    r: 'Inject clock and randomness through one seam each, lint against direct reads, and treat irreproducible failures as harness bugs before treating them as product bugs.',
  },
  {
    t: 'Digest: gates people actually run',
    k: 'digest',
    a: "A closing digest on the meta-lesson of the quarter's harness writing.",
    f: [
      "Across every piece this quarter, the predictor of a gate's value was runtime × trust: sub-ten-minute gates with deterministic failure modes got run and caught things; everything else decayed.",
      'The second predictor was failure-action clarity — gates whose failures named the next step were fixed in hours; gates whose failures required interpretation rotted into skips.',
      "The digest's advice for new teams is unglamorous: start with one deterministic nine-minute lane, write failure-actions as comments, and add gates only when a real incident demands them.",
    ],
    w: 'Gates are habits, and habits form around fast, trustworthy feedback loops or not at all.',
    r: 'Keep runtime × trust small, write the failure action first, and let incidents — not aspiration — justify every new gate.',
  },
];

// F5 — observability & structured logging (n=111..128)
const F5_SPECS: FamilySpec[] = [
  {
    t: 'Canonical log lines for request lifecycle',
    k: 'research',
    a: 'One wide, structured event per request beats a stream of narrow logs that no one can join back together.',
    f: [
      'Adopting a canonical event per request — identifiers, timings, outcome, and the three domain facts that matter — cut our incident investigation time from log-archaeology to a single grep, with a measured mean of forty minutes saved per incident.',
      'The wide-event discipline surfaced a design smell immediately: handlers that could not name their three domain facts were handlers that did not know what they were for.',
      'Retention economics favored the wide line too: one event per request with selected fields indexed beat five narrow events with full-text indexing on storage by sixty percent at equal queryability.',
    ],
    w: 'Canonical events trade schema governance for joinability; without an owner they accrete fields like a junk drawer.',
    r: 'Emit one canonical event per request, make every field have an owner and a reason, and audit the schema quarterly for dead weight.',
  },
  {
    t: 'Trace propagation across process boundaries',
    k: 'research',
    a: 'A trace that dies at the first process boundary answers nothing about where the time went.',
    f: [
      'Instrumenting the three boundaries — HTTP client, queue producer, job runner — with the same trace context made the p99 waterfall visible for the first time; the prior dashboard had blamed the wrong layer for a quarter.',
      'Propagation needed a fallback story: legacy services that dropped context were bridged by a proxy that re-injected it, and the bridge tracked a steady decline in untraced hops as services modernized.',
      'The trace context became load-bearing debugging infrastructure: teams began refusing cross-service calls without it, which was the cultural moment observability stopped being optional.',
    ],
    w: 'Propagation is a cross-team contract with real versioning pain; the prize is waterfalls that name the guilty layer.',
    r: 'Propagate trace context at every boundary, bridge legacy drops explicitly, and make untraced hops visible enough to embarrass them away.',
  },
  {
    t: 'Metrics with opinions: alerting on what users feel',
    k: 'research',
    a: 'An alert on a dashboard number nobody feels is a pager subscription with no users.',
    f: [
      'We deleted forty-one alerts and kept nine, chosen by one criterion — each corresponded to an experience a user could describe in a sentence — and the page volume fell ninety percent with zero missed user-visible incidents.',
      'The deleted alerts were not wrong, they were premature: they fired on internal states that users could not feel, and their remediation was "wait for the real alert to fire".',
      'The nine survivors were all derived metrics — error budget burn, p99 above the perceptual threshold, queue age past the staleness bound — which made every page a user sentence, which made every page actionable.',
    ],
    w: 'Opinionated alerting trades coverage theater for pager trust; the trust is what makes on-call sustainable.',
    r: 'Keep only alerts a user could have written, derive them from perceptual thresholds, and review the deletion list for the premature alerts worth restoring later.',
  },
  {
    t: 'Transcript: the observability budget meeting',
    k: 'transcript',
    a: 'A transcript of the meeting where the team priced observability like a feature, not a tax.',
    f: [
      'The meeting opened with the storage bill: unbounded trace retention had doubled spend in two quarters while investigation queries touched less than one percent of stored spans.',
      'Sampling policy replaced retention policy: keep one hundred percent of error traces and one-in-a-hundred of successes, at head-of-sampling where the decision is made before the span is stored.',
      'The room also priced the query side — pre-aggregated dashboards for the questions asked weekly, raw traces for the questions asked monthly — and the combined policy held spend flat through the next doubling of traffic.',
    ],
    w: 'Observability without a budget becomes the most expensive feature nobody roadmapmed; sampling policy is the budget.',
    r: 'Sample at the head by outcome, pre-aggregate the weekly questions, and review the sampling ratios when traffic doubles.',
  },
  {
    t: 'Digest: structured events that paid rent',
    k: 'digest',
    a: 'A digest of the event schemas that earned their keep across four deployments.',
    f: [
      'The request-lifecycle canonical line held its top slot: every deployment reported it as the first query in every investigation and the last one anyone would give up.',
      'The boundary-crossing event — request, response, verdict, latency per crossing — won the agent and pipeline deployments, where the interesting failures live between components rather than inside them.',
      'The pattern that failed everywhere was the kitchen-sink debug event: unbounded, unowned, queried only during the incident that created it, and_storage cost without an investigation ever reusing it.',
    ],
    w: 'Events earn rent by being queried in investigations that did not create them; everything else is confetti.',
    r: 'Keep canonical and boundary events, sample them head-side, and delete debug confetti after its incident closes.',
  },
  {
    t: 'Sampling strategies for high-volume events',
    k: 'research',
    a: 'At scale you choose what to store before you store it, and the choosing is the design.',
    f: [
      'Head sampling by outcome — all errors, one percent of successes — preserved every failure mode while cutting volume ninety-eight percent; tail sampling arrived too late to help storage and introduced its own loss window.',
      'Deterministic sampling by identifier (hash-modulo) kept individual entities\' histories whole, which mattered for support: "show me everything about this user" stayed answerable at one percent sampling.',
      'The sampling config became versioned schema: changing ratios or keys required the same review as a schema migration, because a silent change rewrites what the data can say.',
    ],
    w: 'Sampling chooses the truth you can afford; un-versioned sampling silently changes the question your data answers.',
    r: 'Sample at the head by outcome, key deterministically by entity, and version every ratio change like a migration.',
  },
  {
    t: 'Log schemas as migration surfaces',
    k: 'research',
    a: 'A log field rename is a breaking API change against every consumer you forgot you had.',
    f: [
      'Renaming one field in a canonical event broke two dashboards, one alert, and an unowned export job over a weekend; the postmortem concluded the event schema had consumers the team had never inventoried.',
      'The remediation mirrored API practice: a schema registry for events, additive-only change policy, deprecation windows with dual emission, and a consumer census run from actual query logs rather than hope.',
      "Six months later the same rename took an afternoon and broke nothing, which the team regarded as the registry's entire ROI demonstrated in one diff.",
    ],
    w: 'Event schemas are public APIs with anonymous clients; treating them as internal is how weekends get ruined.',
    r: 'Register event schemas, change additively, deprecate with dual emission, and census consumers from query logs, not memory.',
  },
  {
    t: 'Interview: debugging with the wide events only',
    k: 'transcript',
    a: 'An interview with an on-call rotation that gave up raw logs entirely.',
    f: [
      'The rotation runs on canonical events plus distributed traces; raw logs exist only on disk for the forensic cases, touched twice in a year.',
      'Their argument is locality: a wide event answers "what happened" in one read, while a log stream answers it in a reconstruction that takes the first thirty minutes of any incident.',
      "The interview's sharpest detail is social: new engineers join the rotation productive in a week because the events are self-describing, and the log-generation archaeology that used to gate onboarding simply is not part of the job anymore.",
    ],
    w: 'Wide events plus traces trade log flexibility for joinability, and joinability is what on-call actually runs on.',
    r: 'Emit canonical events, trace the boundaries, and keep raw logs as the forensic archive rather than the primary interface.',
  },
  {
    t: 'Digest: cardinality discipline',
    k: 'digest',
    a: 'A digest of cardinality blowups and the disciplines that prevented the next one.',
    f: [
      'Three of four blowups shared a cause: an unbounded user identifier promoted into a label, meeting a marketing campaign, meeting a time series database that charged by series.',
      'The disciplines that held: enumerate label values at design time, derive high-cardinality questions onto logs where they are queried ad hoc, and alarm on series-count growth as a first-class metric.',
      'The fourth blowup was subtler — a bounded-but-large label set (region × plan × tier) whose cross-product exploded quietly — caught only by the series-growth alarm that had been added after blowup three.',
    ],
    w: 'Cardinality is a budget that products spend without asking; the alarm is the asking.',
    r: 'Enumerate labels, push ad-hoc questions to logs, and alarm on series growth before the bill does.',
  },
  {
    t: 'Failure-mode tables as alert documentation',
    k: 'research',
    a: 'An alert whose page does not name its failure mode is a riddle delivered at 3 a.m.',
    f: [
      'We attached a failure-mode table to every alert — symptom, likely causes, first query, escalation path — and mean time to mitigation fell by half with no tooling change at all.',
      "Writing the tables exposed three alerts whose failure modes nobody could articulate; those alerts were deleted, and none was missed, which was the tables' second dividend.",
      'The tables now live next to the alert definitions in the repo, reviewed with them, and the rotation treats a paged alert without a table as a bug in the alert.',
    ],
    w: 'Documentation that ships with the definition stays true; documentation that lives elsewhere lies quietly.',
    r: 'Attach failure-mode tables to alerts, review them with the definitions, and delete any alert whose table cannot be written.',
  },
  {
    t: 'SLOs that survived contact with users',
    k: 'research',
    a: 'An SLO is a promise about user experience written in telemetry grammar, and most fail by promising something users cannot perceive.',
    f: [
      'Our first SLO family measured server-side latency percentiles; users complained while dashboards burned green, because the percentiles excluded the client-side tail where the experience actually lived.',
      'The surviving SLOs were phrased perceptually — "search answers render within two seconds", "sync completes within thirty seconds of a change" — with the telemetry engineered to measure the sentence, not a proxy for it.',
      'Error budgets tied to perceptual SLOs changed release behavior: budget burn paused feature ships, and the pause argument was a user sentence, which won debates that server-side numbers never had.',
    ],
    w: 'Perceptual SLOs cost telemetry engineering and buy governance that users can audit with their own experience.',
    r: 'Write SLOs as user sentences, measure the sentence itself, and let error budgets spend on the experience users actually have.',
  },
  {
    t: 'Transcript: the dashboard spring cleaning',
    k: 'transcript',
    a: 'A transcript of the session that took a hundred-dashboard wall down to eleven.',
    f: [
      'The method was brutal and simple: for each dashboard, when was it last viewed by anyone other than its author; the long tail had median last-view dates over a year.',
      'The eleven survivors each answered a named operational question on the first screen, without scrolling, and their titles were rewritten as the questions themselves.',
      'The deleted dashboards were archived, not destroyed, and three were resurrected within a month — each with an owner, a question, and a view count that proved the need.',
    ],
    w: 'Dashboards are answers; without a question and an owner they are wallpaper, and wallpaper hides the wall.',
    r: 'Title dashboards as questions, archive the unviewed, and let resurrections prove their need with view counts.',
  },
  {
    t: 'Digest: on-call reading list',
    k: 'digest',
    a: "A digest of the quarter's observability writing worth an afternoon.",
    f: [
      "The canonical-log-line argument piece remains the genre's best ROI story: forty minutes saved per incident, measured, with the schema-governance caveat taken seriously.",
      'The sampling chapter from the high-volume handbook is the practical one — head versus tail, deterministic keys, versioned ratios — and is short enough to hand to a new engineer on day one.',
      'The SLO piece reframes the whole exercise around user-perceptible sentences and belongs in the same reading session as the alert failure-mode tables; together they cover what to measure and how to page on it.',
    ],
    w: 'The genre keeps relearning one lesson: observability is for investigations, and anything that does not help an investigation is expense.',
    r: 'Read the canonical-line piece, adopt the failure-mode table habit, and phrase your next SLO as a sentence a user would sign.',
  },
  {
    t: 'Correlation IDs that survive async hops',
    k: 'research',
    a: 'A correlation identifier that dies at the queue is a story that ends at the interesting part.',
    f: [
      'Our traces stopped cleanly at the queue boundary; the job runner had no propagation convention, and an entire class of latency mysteries lived in that untracked hop until the convention was made mandatory in the runner template.',
      "The durable pattern is explicit re-emission: the job's first act is to emit the boundary event carrying the inbound context, so the continuation is a query rather than a guess.",
      'Queue depth between emission and pickup became measurable only after propagation worked end to end, and it turned out to be the actual p99 villain in two of three services audited.',
    ],
    w: 'Propagation conventions are cheap to mandate in templates and expensive to retrofit across a fleet; the boundary event is the audit that proves the convention holds.',
    r: 'Put propagation in the job template, emit the boundary event on pickup, and audit untracked hops monthly.',
  },
  {
    t: 'Structured events from edge devices',
    k: 'research',
    a: 'Devices in pockets produce events under constraints servers never meet: no fleet debugger, hostile networks, and batteries.',
    f: [
      "Batch-and-forward event shipping with local spool survived airplane-mode afternoons that streaming exporters turned into data loss; the spool's overflow policy (drop-oldest, keep-error-priority) preserved failure evidence while shedding routine volume.",
      'Clock discipline mattered more than on servers: events carried device-reported time plus a monotonic sequence, and ingestion reconstructed honest ordering from the pair when wall clocks wandered.',
      'Upload compression halved radio-on time, which showed up as measurably battery savings and, in a finding nobody planned, as better upload reliability on congested networks.',
    ],
    w: 'Edge telemetry trades immediacy for survivability; the spool is the difference between degraded and absent.',
    r: 'Spool locally, prioritize failures over routine volume, carry sequence numbers alongside clocks, and compress before the radio wakes.',
  },
  {
    t: 'Digest: query patterns worth pre-aggregating',
    k: 'digest',
    a: 'A digest of which recurring queries deserved pre-aggregation, and how the decisions were made.',
    f: [
      'The deciding input was query logs, not intuition: the weekly questions were counted, and the top five accounted for eighty percent of query volume — all five became pre-aggregated dashboards.',
      'One deliberate exception stayed raw: the monthly forensic questions, whose variety defeated pre-aggregation and whose rarity did not justify it, so raw retention was scoped to exactly that latency window.',
      "The digest warns against the opposite failure: a team that pre-aggregated everything found its aggregates encoding yesterday's questions, and the raw data needed to answer new ones had already been aged out.",
    ],
    w: 'Pre-aggregate the questions you actually ask, keep raw scope for the ones you cannot predict, and let query logs — not taste — decide.',
    r: 'Count queries quarterly, aggregate the top five, scope raw retention to the forensic window, and revisit when the questions change.',
  },
  {
    t: 'Postmortem archaeology with canonical events',
    k: 'research',
    a: 'The best postmortems are written from events that existed before the incident, and the worst are written from reconstructions after it.',
    f: [
      'We audited a quarter of postmortems and found a clean split: incidents over canonical-event surfaces produced causal narratives within a day; incidents over sparse logging produced narratives that leaned on reproduced behavior and hedges.',
      "The audit's prescription was preemptive: any new service shipped with its canonical event schema in the same PR as its first handler, because retrofitting events after an incident reconstructs the past badly.",
      'The strongest finding was cultural: postmortems written from events proposed cheaper remediations, because the event schema showed which question the next incident would ask and the fix was to answer it in advance.',
    ],
    w: 'Events are postmortem infrastructure; their absence converts incidents into folklore.',
    r: 'Ship the event schema with the first handler, review it when the postmortem asks a question it cannot answer, and treat reconstruction-heavy narratives as an observability gap, not a writing problem.',
  },
];

// F6 — Postgres schema design & migrations (n=129..146)
const F6_SPECS: FamilySpec[] = [
  {
    t: 'Expand-and-contract migrations without downtime',
    k: 'research',
    a: 'Zero-downtime schema change is a three-act structure: add the new shape, backfill dual-write, drop the old shape only when nothing reads it.',
    f: [
      'Our contract became explicit after a failed big-bang migration: every change ships as three PRs — additive schema, dual-write backfill with a verification query, and a removal PR gated on a zero-read audit of the old column.',
      'The verification query was the load-bearing step: counting rows where old and new disagreed, run nightly during the backfill window, caught two transform bugs that unit tests had blessed.',
      'The removal PR carried the audit as evidence — literal query output showing zero readers and zero divergent rows — which turned drop decisions from debates into paperwork.',
    ],
    w: 'Expand-and-contract costs three PRs of discipline per change and buys the ability to stop at any act; big-bang saves PRs and spends outages.',
    r: 'Add, backfill with verification, remove only on audited zero-reads — and never compress the acts under deadline pressure, because act three is where the outages live.',
  },
  {
    t: 'Constraint-first schema design',
    k: 'research',
    a: 'Every invariant the database can enforce is an invariant no deploy can regress.',
    f: [
      'We moved five application-level validations into CHECK constraints and foreign keys, and the invalid rows that had been appearing in support tickets for months stopped appearing entirely — including from code paths nobody knew wrote.',
      "The constraint catalog became the schema's documentation: a new engineer could enumerate the system's invariants by listing constraints, which no amount of application-code reading had provided.",
      'One constraint genuinely belonged in application code (a fuzzy, evolving business rule), and the discipline was knowing the difference: constraints for facts, application logic for policy.',
    ],
    w: 'Database constraints are the cheapest enforcement layer and the least bypassable; the cost is that changing your mind requires a migration.',
    r: 'Enforce facts with constraints, keep policy in application code, and treat every support ticket about invalid data as a constraint you forgot to write.',
  },
  {
    t: 'Partial and covering indexes measured',
    k: 'research',
    a: 'Indexes are storage and write-time subscriptions; every one should have a query it can name.',
    f: [
      'We audited a fifty-index table and found eleven with zero recorded usage in a month of query logs; dropping them improved write throughput on the hot path by fifteen percent and cost nothing measurable anywhere.',
      'Two of the eleven were "anticipatory" — created for queries that never shipped — and the audit policy now requires the PR to name the query an index serves, with the query plan attached.',
      'Covering-index conversions on the two hottest queries cut heap fetches to zero and p99 latency by half, at less storage cost than the eleven dead indexes freed.',
    ],
    w: 'Index discipline is a subscription service where the rent is write throughput; unnamed queries are subscriptions nobody remembers buying.',
    r: 'Audit usage monthly, require a named query per index PR, and reinvest dead-index writes into covering indexes for the hot paths.',
  },
  {
    t: 'Transcript: the migration that took eleven minutes',
    k: 'transcript',
    a: 'A transcript of the cutover review for a large-table migration that ran in minutes rather than the feared hours.',
    f: [
      'The trick was not a clever tool but batching discipline: the backfill ran in ten-thousand-row chunks with adaptive delays keyed to replication lag, so the migration never outpaced the replicas it was supposed to survive.',
      'The chunk size came from a rehearsal on a production-scale snapshot, run twice, which also produced the eleven-minute estimate the room was so pleased with.',
      'The cutover kept a reverse-migration script tested in rehearsal, which the room agreed was the difference between a planned change and a prayer.',
    ],
    w: 'Migration speed is a function of respect for replication lag; rehearsals on production-scale snapshots are how the respect becomes numbers.',
    r: 'Chunk adaptively against lag, rehearse on snapshots twice, and keep the reverse path tested — the rehearsal is the migration.',
  },
  {
    t: 'Digest: migration tooling worth stealing',
    k: 'digest',
    a: 'A digest of migration tooling patterns three teams adopted and one they rejected.',
    f: [
      "All three adopting teams converged on checksum verification: the migrated table's content hash computed against the source as a gate, which twice caught silent transform bugs that row counts had blessed.",
      'The rejected pattern was the transactional-everything tool: wrapping giant backfills in single transactions bought atomicity the locking cost made unusable, and its failures were louder but no less total.',
      'The sleeper pattern was shadow-cutover reads: dual-reading old and new for a window with diff alarms, which one team ran for a week and credited with the only zero-incident cutover of its year.',
    ],
    w: 'Verification is the tooling: checksums over counts, shadow reads over optimism, rehearsals over estimates.',
    r: 'Steal the checksum gate and the shadow-read window; skip the giant transaction; rehearse until the estimate is a measurement.',
  },
  {
    t: 'UUIDv7 keys and index locality',
    k: 'research',
    a: 'Random UUIDs scatter inserts across the whole B-tree; time-ordered identifiers keep the hot pages hot.',
    f: [
      "Switching a high-write table from UUIDv4 to UUIDv7 reduced index write amplification measurably — the tree's rightmost pages absorbed the inserts, and buffer hit rates on the hot index rose from the eighties to the high nineties.",
      'The change also made cursor pagination honest: ordered identifiers give stable, index-aligned cursors where random ones forced the offset machinery that was degrading as tables grew.',
      'The migration itself was the expand-and-contract playbook — new column, dual-write, backfill, audit, drop — and took the same eleven-chunked-batch discipline as any large rewrite.',
    ],
    w: 'Time-ordered keys trade a sliver of unguessability for index locality; for public-facing identifiers, pair them with a separate opaque handle.',
    r: 'Use time-ordered primary keys on hot tables, keep opaque public handles separate, and migrate with the same three-act discipline as any schema change.',
  },
  {
    t: 'Row-level security as an application boundary',
    k: 'research',
    a: 'Row-level security moves tenant isolation from application discipline to database enforcement, which is only a win if the policies are as reviewable as code.',
    f: [
      "Enabling RLS on the two multi-tenant tables converted a class of cross-tenant leak bugs into constraint violations — the application bugs still shipped, but the database refused to fetch the wrong tenant's rows.",
      'Policy review became the hard part: policies grew combinatorial with role exceptions, and the team adopted a policy test suite — connect as each role, attempt the reads and writes that must fail, assert the failures — which made policies as testable as handlers.',
      'The performance cost was honest and small: with the tenant column indexed, policy evaluation added under two percent to query latency on the audited paths.',
    ],
    w: 'RLS converts isolation from convention to enforcement and policy complexity into the new review burden; without policy tests the cure can outgrow the disease.',
    r: 'Enable RLS where tenants share tables, index what policies filter on, and test policies by role with failure assertions like any other code.',
  },
  {
    t: 'Queue tables and the idle-worker problem',
    k: 'research',
    a: 'A Postgres queue is a beautiful thing until a hundred workers poll one table and the lock contention eats the throughput.',
    f: [
      'Our first queue used SELECT-then-UPDATE and collapsed at forty workers: every worker raced the same hot rows, and throughput fell as workers rose — the opposite of the intended scaling.',
      'SKIP LOCKED in the claim transaction fixed the contention class entirely; the same forty workers processed eight times the volume with flat lock waits, and the change was two lines.',
      'The residual bottleneck became the visibility map: unvacuumed completed rows slowed the claim scan, and the remediation was aggressive autovacuum tuning on the queue table plus archiving completed rows to history on a schedule.',
    ],
    w: 'Postgres queues are excellent at moderate scale and demand respect for locking, vacuum, and row lifecycle once they grow.',
    r: 'Claim with SKIP LOCKED, tune vacuum for the queue table specifically, and archive completed rows before they become the new bottleneck.',
  },
  {
    t: 'Interview: one database administrator, zero database administrators',
    k: 'transcript',
    a: 'An interview with a team that dissolved its DBA role into schema-review practice.',
    f: [
      'The team replaced the DBA bottleneck with a schema-review rotation: every migration PR gets a reviewer from the rotation, equipped with the migration checklist that the DBA had formerly embodied.',
      'The checklist is short — invariants as constraints, index names its query, expand-and-contract for changes, rehearsal evidence for cutovers — and lives in the repo where the rotation cannot avoid it.',
      'Two years on, the interview subjects credit the rotation with something subtler than safety: schema literacy spread across the team, and design discussions now happen before the migration instead of after it.',
    ],
    w: 'Distributing database judgment costs checklist discipline and buys a team that designs schemas deliberately rather than deferentially.',
    r: 'Rotate schema review, keep the checklist in the repo, and treat the rotation as the mechanism that spreads judgment rather than a burden that shares it.',
  },
  {
    t: 'Digest: JSONB discipline',
    k: 'digest',
    a: 'A digest of JSONB usage policies that kept flexibility from becoming schema anarchy.',
    f: [
      'The winning policy was typed envelopes: JSONB columns with a declared top-level shape enforced by CHECK constraints, free-form only within named sub-objects whose schema is explicitly unstable.',
      'Two teams published query logs proving the point: every hot JSONB query eventually sprouted a path expression that belonged in a real column, and the migration to promote it was routine where the envelope policy held and archaeology where it did not.',
      "The anti-pattern both teams named was the omnibus blob — one metadata column absorbing every feature's fields — which made every table change-free and every query slower.",
    ],
    w: 'JSONB buys schema flexibility at query cost; the envelope policy keeps the flexibility boxed where it cannot metastasize.',
    r: 'Declare envelope shapes with CHECKs, keep unstable sub-objects named, and promote hot path expressions to columns before the query logs complain twice.',
  },
  {
    t: 'Connection pooling and the pool-size myth',
    k: 'research',
    a: 'More connections is not more throughput; on Postgres it is usually just more waiting.',
    f: [
      "We halved a service's pool from two hundred to ninety and watched p99 latency drop by a third: the extra connections had been buying contention on locks and memory, not parallelism.",
      "The right number came from Little's-law arithmetic on measured service time and target concurrency, not from the folklore maximum — and it was stable enough to configure once per service tier.",
      'Pooler-tier separation (transaction pooling for the many, session pooling for the few prepared-statement users) resolved the compatibility conflicts that had driven the oversized pool in the first place.',
    ],
    w: 'Pool sizing is arithmetic, not bravado; the folklore maximum is usually the source of the latency it is blamed for curing.',
    r: 'Size pools from service-time arithmetic, split transaction from session pooling, and treat "raise the pool" as a hypothesis to measure, not a knob to turn.',
  },
  {
    t: 'Transcript: the vacuum incident review',
    k: 'transcript',
    a: 'A transcript of the review of a transaction-ID wraparound near-miss that a dashboard caught in time.',
    f: [
      'The incident: an aggressive anti-wraparound vacuum had been running for six hours on the largest table during peak traffic, discovered only because a replica-lag dashboard crossed a threshold nobody had tuned.',
      "The review found the root cause in an old freeze policy interacting with a table that had grown past the tuning's assumptions — the settings were right for the table that existed, wrong for the table that did.",
      'The actions were unheroic: age-based alerts on every database, freeze tuning revisited on the big tables annually, and a quarterly rehearsal of the manual-advance procedure that nobody wanted to learn during an incident.',
    ],
    w: 'Autovacuum settings decay silently as tables grow; the review cadence is the antidote, and the alerts are the reminder.',
    r: 'Alert on transaction age everywhere, revisit freeze tuning when tables grow an order of magnitude, and rehearse the manual procedures on a calendar, not during an incident.',
  },
  {
    t: 'Generated columns for derived fields',
    k: 'research',
    a: 'Derived fields that live in application code drift; derived fields the database computes cannot.',
    f: [
      'We converted three application-maintained derived fields (a normalized slug, a lowercase lookup key, a coalesced display name) to generated columns and deleted the maintenance code that four services had each implemented slightly differently.',
      'The generated definitions became the single source of truth that the four implementations had never managed to be, and a long-standing class of "search misses this row" bugs ended.',
      'One field was a poor fit — its derivation depended on another table — and the discipline held: generated columns for row-local derivations only, cross-row derivations stay in triggers or application logic where they can be reasoned about.',
    ],
    w: 'Generated columns remove a whole drift class for row-local derivations and are the wrong tool the moment the derivation leaves the row.',
    r: 'Generate row-local derived fields in the schema, keep cross-row derivations in reviewable logic, and delete every application copy of a derivation the database now owns.',
  },
  {
    t: 'Digest: schema review checklists that worked',
    k: 'digest',
    a: 'A digest of schema-review checklists, compared for what they actually caught.',
    f: [
      'The checklists that caught real problems shared three entries: every invariant as a constraint, every index named by its query, and every change expressed as expand-and-contract — everything else was style.',
      'The longest checklist in the digest caught the least, mostly style disagreements, and the team using it skipped reviews under deadline at twice the rate of the short-checklist teams.',
      'One checklist added an entry worth stealing wholesale: "what does the rollback PR look like" — asked at review time, it reshaped designs toward reversible changes before any code was written.',
    ],
    w: 'Review checklists earn their length by catch-rate; every style entry dilutes the entries that protect.',
    r: 'Keep the three protective entries, add the rollback-question, and cut anything you cannot tie to a caught incident.',
  },
  {
    t: 'Timezone-safe timestamp storage',
    k: 'research',
    a: 'Store instants, not wall times, unless the wall time itself is the datum — and know which one every column holds.',
    f: [
      'Our audit found three columns storing wall times that downstream code treated as instants, and the DST transitions converted that confusion into duplicated and missed scheduled work twice a year, reliably, for years.',
      'The policy that held: timestamptz for instants everywhere, a separate date column where the human calendar day is itself the datum (birthdays, publication dates), and never a text column wearing a timestamp costume.',
      'The migration was the standard three acts, plus one twist: the backfill had to choose a timezone interpretation for legacy wall times, and the choice was documented in the migration itself so future archaeologists would know what we had assumed.',
    ],
    w: 'Timestamp correctness is mostly naming discipline — instant versus calendar day — enforced before the first DST incident rather than after it.',
    r: 'Store instants as timestamptz, calendar days as date, document interpretation assumptions in the migration, and audit for text-typed timestamps quarterly.',
  },
  {
    t: 'Read replica routing that knew its limits',
    k: 'research',
    a: 'Replicas buy read scale only for queries that tolerate reading slightly-old facts, and the routing layer has to know which queries those are.',
    f: [
      'Our replica router started optimistic — everything readable went to replicas — and produced an embarrassing bug class: read-your-own-write flows served stale rows milliseconds after the write committed.',
      'The fix was explicit routing classes: sticky-after-write for user-facing reads within a session window, replica for analytics and listings, primary for anything immediately after a mutation, each declared at the query call site.',
      'Replication lag became a first-class metric with a routing consequence: when lag exceeded the sticky window, the router degraded to the primary for the affected class rather than serving staleness that would violate the contract.',
    ],
    w: 'Replica routing is a staleness-contract negotiation per query class; undeclared contracts produce bug reports with "sometimes" in them.',
    r: 'Declare routing class per query, honor read-your-own-writes with a sticky window, and let lag metrics degrade routing before users degrade trust.',
  },
  {
    t: 'Digest: Postgres reading list',
    k: 'digest',
    a: "A closing digest of the quarter's schema-and-operations writing.",
    f: [
      "The expand-and-contract piece with checksum verification evidence is the quarter's must-read and carries the three-PR discipline into territory the older guides waved at.",
      "The pool-sizing arithmetic article killed a folklore maximum with Little's law and a case study, and half the digest's readers shrank their pools the same week.",
      'On the design side, the constraint-first argument — facts as constraints, policy as code — pairs with the generated-columns piece as a coherent philosophy of letting the database hold the truth it can.',
    ],
    w: "The quarter's theme: the database is an enforcement partner, not a dumb store, and every article that treated it that way aged well.",
    r: 'Read the migration piece before your next cutover, the pooling piece before your next scaling panic, and the constraint pieces before your next schema review.',
  },
];

// F7 — edge networking & offline queues (n≈144..161)
const F7_SPECS: FamilySpec[] = [
  {
    t: 'Exponential backoff with full jitter in the wild',
    k: 'research',
    a: 'Retries without jitter synchronize fleets against the very dependency they are trying to spare.',
    f: [
      'We measured a dependency recovery after a restart: forty clients retried in lockstep and knocked it back down twice before the jitter fix landed; after full jitter, the same recovery absorbed the fleet without a second outage.',
      'Full jitter beat equal-jitter on tail retry latency in our traces, at the cost of occasionally unlucky long waits — bounded by a retry ceiling that kept the worst case under ninety seconds.',
      'The retry budget — no more than ten attempts per logical operation, counted across the fleet — converted the worst pathological case from an outage amplifier into a bounded delay.',
    ],
    w: 'Backoff policy is fleet empathy encoded in a sleep function; the budget is the part that keeps empathy from becoming infinity.',
    r: 'Jitter fully, bound every retry ladder, and count retries against an operation budget rather than a hope.',
  },
  {
    t: 'Offline queues with durable local state',
    k: 'research',
    a: 'An offline-first product needs an outbox that treats the network as an occasional rumor.',
    f: [
      'Our outbox design survived airplane-mode sessions and process kills by writing intents to local durable storage before acknowledging the user, then draining on connectivity with idempotency keys the server already understood.',
      'Ordering mattered for one operation class (edits to the same record) and not for the rest; splitting the queue into ordered and unordered lanes kept the ordered lane tiny and the unordered lane parallel.',
      'Drain policy became the tuning surface: aggressive drains burned battery for nothing on flaky links, while adaptive draining keyed to link quality halved radio-on time with no measurable delivery delay.',
    ],
    w: 'Durable outboxes trade local write cost for user trust; the drain policy is where the battery budget is actually decided.',
    r: "Persist intents before acknowledging, split ordered from unordered, drain adaptively, and reuse the server's idempotency keys as the contract.",
  },
  {
    t: 'Idempotency keys as an API contract',
    k: 'research',
    a: 'A retried request must mean the same thing to the server as the original, or retries become duplicates with plausible deniability.',
    f: [
      'We made idempotency keys mandatory on every mutating endpoint and deleted an entire family of duplicate-record support tickets that had run at a steady trickle for two quarters.',
      'The server kept key-to-result mappings for seventy-two hours, which bounded storage while covering any plausible retry window, and late replays after expiry returned a typed "key expired, resubmit fresh" rather than a silent duplicate.',
      'The client contract mattered equally: keys derived deterministically from the intent (not fresh per attempt) meant a crashed and relaunched app resumed with the same key rather than minting a new duplicate.',
    ],
    w: 'Idempotency is a two-sided contract with a storage cost on one side and a derivation discipline on the other; either side alone still produces duplicates.',
    r: 'Require keys on mutation, derive them deterministically from intent, expire loudly, and store results for a window longer than any retry ladder.',
  },
  {
    t: 'Transcript: the captive-portal incident',
    k: 'transcript',
    a: 'A transcript of the review of a three-day incident where a captive portal made every client believe it was online.',
    f: [
      'The portal answered every request with a two-hundred redirect to a sign-in page, which the connectivity check of the era dutifully interpreted as health; clients queued work, drained batteries, and delivered nothing.',
      'The remediation was a probe with a content assertion — fetch a known static asset and verify its checksum — which no portal flattery could satisfy, plus a fallback of trusting actual request failures over probe successes.',
      'The review\'s cultural note: the check had been "working" in tests because tests never met a captive portal, and the fix added portal simulation to the connectivity harness the same afternoon.',
    ],
    w: 'Connectivity is a claim with a verifier; health checks that accept any response are optimism with a timeout.',
    r: 'Probe with content assertions, trust failures over successes at the transport layer, and simulate portals in the harness forever after.',
  },
  {
    t: 'Digest: adaptive upload scheduling',
    k: 'digest',
    a: 'A digest of upload-scheduling policies measured on flaky cellular links.',
    f: [
      'Wi-Fi-first policies with cellular fallback delivered slowest overall on mixed days: the fallback fired too late, after the user had left every good link behind; link-aware scheduling that used current quality beat both by wide margins.',
      'Small-chunk uploads with per-chunk resumption dominated large-object uploads on cellular: a dropped link cost one chunk rather than the whole object, and completion rates doubled at the same average bandwidth.',
      "Battery findings favored burst uploads over trickles: consolidating radio-on time measurably extended battery despite identical byte counts, which reshaped two products' background-sync designs.",
    ],
    w: 'Upload policy is a three-way trade among completion rate, battery, and latency, and link-awareness is the lever that relaxes it.',
    r: 'Schedule on measured link quality, upload in resumable chunks, and burst the radio rather than trickling it.',
  },
  {
    t: 'Request coalescing for cold-start storms',
    k: 'research',
    a: 'When a service restarts, its callers all ask the same question at once; coalescing turns the thundering herd into one line.',
    f: [
      'On cache expiry our service fan-out multiplied identical upstream requests forty-to-one during cold windows; single-flight coalescing collapsed the fan-out to one and served the rest from the promise, cutting upstream load ninety-seven percent.',
      'Coalescing needed a timeout discipline of its own: a failed in-flight request briefly poisoned the key for followers, so failures released followers to retry independently after a short barrier rather than after the full ladder.',
      'The coalescing window became a tuning surface between freshness and load: one hundred milliseconds was invisible to users and halved steady-state upstream traffic on hot keys.',
    ],
    w: 'Single-flight trading is the rare optimization that improves load and latency together, provided failure handling releases followers honestly.',
    r: 'Coalesce hot keys behind single-flight, break failure poisoning with a short barrier, and tune the window to the freshness contract.',
  },
  {
    t: 'Timeout ladders for layered calls',
    k: 'research',
    a: 'Every call in a chain needs a timeout that leaves room for its children, or the outer layer cancels work the inner layers are about to finish.',
    f: [
      "Our outer gateway timeout (five seconds) was tighter than an inner dependency's own (eight), producing cancellations that looked like dependency failures and poisoned circuit breakers for an hour after every slow batch.",
      "The ladder rule that fixed it: outer budget exceeds inner budget plus serialization overhead, and the innermost timeout is the tightest — the exact inverse of the accident's configuration.",
      'Timeouts also became visible: every budget is exported as config with a comment naming its parent, and a lint pass flags any ladder inversion at deploy time rather than incident time.',
    ],
    w: 'Timeout configuration is a tree with an invariant — children fit inside parents — that nobody checks until the tree bites.',
    r: 'Compute ladders from the leaves up, export budgets as commented config, and lint for inversions before they become postmortems.',
  },
  {
    t: 'Circuit breakers tuned by dependency class',
    k: 'research',
    a: 'A breaker is state machinery for failing fast; its thresholds are a per-dependency negotiation, not a constant.',
    f: [
      'We tuned breakers by dependency class — critical-path, latency-tolerant, best-effort — and the failure modes separated cleanly: critical-path breakers tripped on error rate, best-effort on latency, each protecting the caller against its actual damage mode.',
      'The half-open probing discipline mattered more than the thresholds: too-eager probes converted recovery into oscillation, and a graduated probe schedule (one, then two, then four) restored traffic without a second trip.',
      'One dependency needed no breaker at all — a local cache whose "outage" was cheaper to serve stale than to break — and knowing which dependencies deserve state machines was the real tuning work.',
    ],
    w: 'Breakers buy fail-fast at the price of state machinery per dependency; the craft is knowing which dependencies are worth the machinery.',
    r: 'Class dependencies by damage mode, graduate the half-open probes, and leave cache-serve-stale paths out of the breaker business entirely.',
  },
  {
    t: 'Interview: syncing from a submarine, more or less',
    k: 'transcript',
    a: 'An interview with a team whose users sync from genuinely terrible networks for genuinely long stretches.',
    f: [
      'Their users surface with hours of queued work on links measured in kilobits; the product contract is that nothing is lost and everything eventually lands, in that order.',
      'The architecture is an ordered outbox per user, chunked resumable uploads, and an application-level checksum conversation at the end of every sync — the checksum being the only thing they fully trust.',
      'Their most-cited practice is rehearsing degradation: a harness that simulates link classes from excellent to hostile, run before every release, because field reports arrive too late to be a test suite.',
    ],
    w: 'Terrible networks reward boring, verifiable machinery over clever protocols; the checksum conversation is trust where no transport can be.',
    r: 'Queue durably, chunk resumably, checksum conversationally, and rehearse degradation before users perform it for you.',
  },
  {
    t: 'Digest: retry storm postmortems',
    k: 'digest',
    a: 'A digest of three published retry-storm postmortems and their common bones.',
    f: [
      "All three storms shared the skeleton: a dependency slowed, retries multiplied offered load exactly as capacity fell, and the dependency's recovery was then prevented by its rescuers — the classic amplification loop.",
      'All three remedies included the same two teeth: full jitter on the retry ladder and a fleet-wide retry budget, and in each case the budget was the tooth that actually bit.',
      'The third common finding was observability: offered load versus accepted load diverged visibly hours before each storm, and nobody was watching the divergence until after the postmortem asked why not.',
    ],
    w: 'Retry storms are self-inflicted by design; jitter and budgets remove the amplification, and watching offered-versus-accepted buys the early warning.',
    r: "Jitter fully, budget fleet-wide, and chart offered against accepted load — the divergence is the storm's birth certificate.",
  },
  {
    t: 'Payload compression at the edge',
    k: 'research',
    a: 'Compressing edge payloads is a battery optimization that happens to be a bandwidth optimization.',
    f: [
      'Enabling response compression on the sync payload halved bytes and radio-on time; on the devices we measured, radio time dominated the energy budget enough that compression showed up as a full day of battery improvement on the heaviest-syncing cohort.',
      'Compression level tuning had a sweet spot well below maximum: the difference between mid and max levels was single-digit bytes-per-cent while measurably burning CPU time that the battery noticed more than the radio saved.',
      'One payload class resisted compression — already-compact binary blobs — and exempting them avoided wasting CPU for two percent savings; the exemption list lived in config with the measurements that justified it.',
    ],
    w: 'Compression trades CPU for radio, and the radio wins on mobile; the exemption list is where the honest arithmetic lives.',
    r: 'Compress text payloads at mid levels, exempt the incompressible with recorded numbers, and measure battery rather than bandwidth to know it worked.',
  },
  {
    t: 'Transcript: choosing a connectivity probe',
    k: 'transcript',
    a: 'A transcript of the argument over what "online" even means for a phone.',
    f: [
      'The positions: link-layer availability (the radio says so), transport reachability (a socket opens), and content verification (a known asset arrives intact) — each strictly stronger and more expensive than the last.',
      'The settled design uses the cheapest signal to trigger the next: link availability triggers a transport probe, transport success triggers content verification, and only content verification flips the UI to online.',
      'The room\'s lasting agreement was epistemic: "online" is a claim about what you can accomplish, and the product should say it only as strongly as it has verified.',
    ],
    w: 'Connectivity is a ladder of increasingly expensive claims; each rung should trigger the next rather than substitute for it.',
    r: "Ladder the probes cheap-to-strong, flip user-facing state only on content verification, and never let the radio's opinion outrank a checksum.",
  },
  {
    t: 'Queue depth as a user-facing signal',
    k: 'research',
    a: 'Users forgive queued work they can see and sue queued work they cannot.',
    f: [
      'We surfaced outbox depth and age in the sync UI — "3 changes waiting" — and support contacts about lost work fell by half even though the underlying reliability numbers were unchanged.',
      'The age signal proved more meaningful than the depth signal: users understood "last synced two hours ago" immediately, while depth required them to know what a change was.',
      "The honesty rule carried the design: the indicator never guessed optimistic, showing the oldest unconfirmed item's age exactly, because a single caught lie would cost more trust than the feature ever bought.",
    ],
    w: 'Queue transparency costs a little UI and buys trust that engineering-hours cannot; the honesty rule is the whole feature.',
    r: 'Show age over depth, never round optimistically, and let the indicator tell the truth the outbox already knows.',
  },
  {
    t: 'Digest: link-quality-aware networking',
    k: 'digest',
    a: 'A digest of designs that adapt behavior to measured link quality rather than assuming a network.',
    f: [
      'The common pattern is a quality signal derived from ordinary traffic — round-trip times and loss on real requests — feeding policy: chunk size, parallelism, and defer-versus-send decisions.',
      'One deployment reported deferring all non-interactive sync while link quality read hostile, then catching up in a burst on recovery, with users reporting a faster product despite moving less data during bad windows.',
      "The digest's caution is stale signals: quality measured minutes ago misleads during transitions, and every design that worked decays the signal aggressively and re-measures before acting on it.",
    ],
    w: 'Link-awareness turns networking from one policy into a small portfolio; the portfolio is only as good as the freshness of its signal.',
    r: 'Derive quality from real traffic, decay the signal fast, and spend good windows on bursts and bad windows on mercy.',
  },
  {
    t: 'Server-driven backpressure headers',
    k: 'research',
    a: 'The server knows when it is drowning; letting it say so in a header beats letting clients infer it from timeouts.',
    f: [
      'A retry-after-style advisory header on 429 and 503 responses cut client-induced load spikes measurably: clients that honored the advisory landed in a smooth ramp instead of the synchronized surge that ignored-advisory clients produced.',
      "The header carried a deadline, not just a delay, so clients could skip the retry entirely when the deadline exceeded the user's patience — converting hopeless retries into honest cancellations.",
      'Advisory compliance was measured and published per client version, which used social pressure where protocol enforcement would have been brittle — and compliance hit ninety-five percent within two releases.',
    ],
    w: 'Backpressure is a conversation the server starts; deadlines make the conversation honest about futility.',
    r: 'Send deadlines in advisories, honor them in clients, cancel when the deadline outruns patience, and publish compliance numbers.',
  },
  {
    t: 'Digest: edge networking reading list',
    k: 'digest',
    a: "A digest of the quarter's networking writing for devices that leave the building.",
    f: [
      'The retry-storm trio of postmortems remains the best teaching set in the genre: three independent teams arriving at jitter-plus-budgets by the same painful route.',
      "The submarine-sync interview is the quarter's most-shared piece, mostly for the checksum-conversation line, which readers report quoting in architecture reviews to immediate effect.",
      'The adaptive-scheduling digest adds the battery arithmetic that pure-networking writing skips, and its burst-versus-trickle finding has reproduced in every measurement we have seen since.',
    ],
    w: "The genre's wisdom is boring machinery, honestly measured; every exciting protocol essay is downstream of a queue that refused to lose work.",
    r: 'Read the postmortems for the teeth, the interview for the philosophy, and the scheduling digest for the numbers your battery already believes.',
  },
];

// F8 — rendering pipelines & typography (n≈162..179)
const F8_SPECS: FamilySpec[] = [
  {
    t: 'Virtualized lists with stable identity',
    k: 'research',
    a: 'Virtualization is an identity problem wearing a performance costume.',
    f: [
      "Our first virtualized list keyed rows by array position and produced, on every data refresh, the classic crime scene: recycled rows wearing the wrong items' content during scroll; stable content-derived keys eliminated the entire artifact class.",
      "Anchor preservation during prepend — keeping the user's viewport pinned to the same content when new items arrive above — required explicit anchor bookkeeping, without which every refresh yanked the reader to the top.",
      'Measured rendering cost fell as expected with windowing, but the user-perceived win came from the identity fixes: jank complaints tracked identity bugs, not frame budgets, almost one for one.',
    ],
    w: 'Virtualization buys frame budgets; stable identity buys the trust that scrolling is not lying to you.',
    r: 'Key by content identity, anchor on prepends, and treat any recycled-row artifact as a correctness bug, not a rendering nit.',
  },
  {
    t: 'Font loading without layout shuffles',
    k: 'research',
    a: 'A font swap that moves the page teaches users the page cannot be trusted to stay still.',
    f: [
      "We eliminated layout shift from font loading with size-adjusted metric overrides: fallback fonts tuned to the webfont's metrics held the geometry stable while the real font arrived, and the shift score fell to zero on the audited pages.",
      "The tuning was measurable, not aesthetic: each pairing's override was derived from font-metric diffs, and the harness rendered sample paragraphs under both fonts and minimized displacement.",
      'The residual shifts traced to line-height differences the metrics could not cover, resolved by fixing line-height at the layout level — which the digest of the exercise concluded should have been the first move anyway.',
    ],
    w: 'Metric overrides trade tuning effort for geometric stability; without them every font arrival is a small earthquake with perfect timing for the reader.',
    r: 'Override fallback metrics deliberately, fix line-height at layout, and measure shift with the harness rather than the eyeball.',
  },
  {
    t: 'Text layout for long-form reading',
    k: 'research',
    a: 'Measure, line length, and rhythm are the whole of long-form readability, and each has numbers.',
    f: [
      'We tuned three measures for a long-form reader — line length into the sixty-to-seventy-five character band, line height to roughly one and a half of the type size, and paragraph spacing to match the leading — and session-completion metrics moved more than any feature change that year.',
      'The numbers were starting points, not laws: one typeface wanted a touch more leading at the same measure, and the harness that rendered sample chapters and asked users to rate comfort found the typeface-specific corrections reliably.',
      'Hyphenation and justification interacted badly on narrow viewports — rivers in the justified columns — and the settled policy was unjustified text with hyphenation only below a width threshold, which read honestly everywhere.',
    ],
    w: 'Readable typography is a small set of measured decisions per typeface; the measurements are cheap and the complacency is expensive.',
    r: 'Set the measure, lead for the typeface not the rule, justify rarely, and let completion metrics — not opinions — settle disputes.',
  },
  {
    t: 'Transcript: the paint-budget negotiation',
    k: 'transcript',
    a: 'A transcript of the meeting where first paint got a hard budget and every surface argued its way under it.',
    f: [
      'The budget landed at one second on mid-tier hardware for first meaningful paint, chosen from field data showing abandonment beginning to bend right after it.',
      'Each surface made its case: the reader split its bundle so the article path painted without the interactive extras; the library deferred everything below the fold; the shell shipped skeletons honest about their own emptiness.',
      "The meeting's standing rule survived everything: nothing may block paint that the user cannot see, and the audit that enforces it runs in CI with a rendered-page check rather than a bundle-size proxy.",
    ],
    w: 'Paint budgets are treaties between surfaces, enforced by rendering measurements rather than byte-count proxies.',
    r: 'Budget paint from field data, defer the invisible, and audit with a rendered page, because bundles lie about experience.',
  },
  {
    t: 'Digest: dark-mode contrast that survived audits',
    k: 'digest',
    a: 'A digest of dark-mode palettes that passed accessibility audits and the arithmetic that got them there.',
    f: [
      'The palettes that survived did not invert: they re-derived contrast for the dark ground, landing body text around the thirteen-to-one band rather than pure white on black, which audits note causes halation and users describe as vibrating.',
      'The recurring failure was semantic colors — success and error hues that passed on light ground and failed on dark, caught only by running the audit in both modes; single-mode audits blessed them every time.',
      "Elevation in the dark palettes was built from surface lightness rather than shadows, and the digest's consensus was that this one decision did more for dark-mode cohesion than any amount of token tweaking after the fact.",
    ],
    w: 'Dark mode is a re-derivation, not an inversion, and the audit must run in both modes or it audits nothing.',
    r: 'Re-derive contrast on dark grounds, audit both modes always, and build elevation from lightness, not shadows.',
  },
  {
    t: 'Image pipelines that respect the reader',
    k: 'research',
    a: 'Images are the heaviest thing on the page and the easiest to ship carelessly.',
    f: [
      'A width-descriptor responsive pipeline — four sizes, modern formats with honest fallbacks — cut image bytes on the reader by two thirds with no perceptible quality loss on the audited devices.',
      'Aspect-ratio boxes eliminated the layout jumps that images arriving late caused, and the fix was one line per image once the metadata was known at render time — the harness for extracting dimensions at build time paid for itself in shift scores alone.',
      "Lazy-loading below the fold respected the reader's bytes, but the first image in the viewport was eagerly loaded and preloaded, because the hero of the page is the one asset whose lateness the user actually feels.",
    ],
    w: "The image pipeline's contract is dimensions-known, sizes-matched, hero-eager, rest-lazy — everything else is tuning.",
    r: 'Ship sizes descriptors, reserve aspect boxes, preload the hero, lazy the rest, and measure shift, not just weight.',
  },
  {
    t: 'Interaction latency and the perceptual thresholds',
    k: 'research',
    a: 'Interface reactions have perceptual deadlines, and missing them reads as breakage rather than slowness.',
    f: [
      "The field's thresholds held under our instrumentation: acknowledgment within a hundred milliseconds of input reads as immediate, task completion under a second reads as fluid, and anything past ten seconds without progress communication reads as broken.",
      'We budgeted interactions against the thresholds and found most "performance work" was actually acknowledgment work: optimistic UI states and instant feedback collapsed perceived latency even where task time was unchanged.',
      'The honesty constraint governed the optimistic states: an optimistic transition must be reversible or true, and the audited regressions all traced to optimistic states the system could not back out of gracefully.',
    ],
    w: 'Latency perception is three deadlines, not a curve; acknowledgment engineering beats raw speed for most interactions.',
    r: 'Acknowledge inside a hundred milliseconds, communicate progress before ten seconds, and never optimistically claim what you cannot unwind.',
  },
  {
    t: 'Interview: a typography system maintained by one person',
    k: 'transcript',
    a: "An interview with the sole maintainer of a product's type system across four surfaces.",
    f: [
      'The system is a scale of eight sizes with two weights and one rule — no new sizes without retiring one — which the maintainer credits with the system still being a system three years on.',
      "Every surface consumes the same tokens, and the maintainer's only enforcement mechanism is a lint rule that rejects raw pixel values in component code; tokens everywhere or the build fails.",
      "The interview's best detail is the type journal: every change to the scale lands with a paragraph on why, which the maintainer says is the only documentation anyone reads, including them.",
    ],
    w: 'A type system survives through scarcity rules and boring enforcement; unlimited scales collapse into per-screen improvisation.',
    r: 'Keep the scale small, enforce tokens by lint, and journal every change with its reason — future you is the audience.',
  },
  {
    t: 'Digest: rendering performance reading list',
    k: 'digest',
    a: 'A digest of rendering-pipeline writing from the quarter.',
    f: [
      "The virtualization-identity piece pinned the genre's best reframe — position keys are the root of recycled-row artifacts — with reproduction cases readers recognized from their own bug trackers.",
      'The paint-budget treaty write-up included the CI rendered-page audit that enforces it, which is the part worth stealing; treaties without audits are framings.',
      'On typography, the long-form measures piece moved completion metrics, and the authors published the harness — sample chapters rendered and rated — which two teams have since reproduced results with.',
    ],
    w: "The genre's useful quarter: identity over windowing, audits over treaties, harnesses over opinions.",
    r: 'Adopt the identity framing, steal the rendered-page audit, and run the typography harness before your next redesign.',
  },
  {
    t: 'Progressive enhancement on interactive readers',
    k: 'research',
    a: 'The article should arrive readable before anything clever arrives at all.',
    f: [
      'We structured the reader so the content painted from static markup with zero blocking requests, then hydrated interactions — and the field data showed readers on the worst measured devices beginning to read eleven seconds before the previous shell finished loading.',
      'Enhancement carried a discipline: every interactive feature degraded to a functional readable state, tested by the enhancement harness with scripting disabled per feature, not merely per page.',
      'The costs were real — dual rendering paths and their test surface — and the team paid them only where field data showed actual readers on constrained devices, which the digest of the decision noted is the only honest reason to pay them.',
    ],
    w: 'Progressive enhancement costs dual paths and buys the worst device in your fleet a working product; pay it where your readers actually are.',
    r: 'Ship content-first, degrade every interaction to readable, and test degradation per feature, not per page.',
  },
  {
    t: 'Transcript: retiring the custom scroll experience',
    k: 'transcript',
    a: 'A transcript of the meeting that deleted a beloved custom scroller and its thousand lines.',
    f: [
      'The custom scroller had been built for a physics feel that testing showed no user had ever commented on unprompted, while its bug tracker held forty-one issues, three of them accessibility-blocking.',
      'The native scroll replacement deleted the entire issue class, restored platform behaviors — momentum, keyboard, screen-reader semantics — that the custom path had quietly broken, and cost nothing users could detect in blind trials.',
      'The room mourned, then enshrined the lesson in the design-review checklist: native unless measured better, and "feels nicer to us" is not a measurement.',
    ],
    w: 'Custom interaction chrome is a tax paid in accessibility bugs for a feeling rarely measured; native is the discount nobody prices.',
    r: 'Default to native, measure any replacement against platform behaviors, and retire chrome whose only defender is its author.',
  },
  {
    t: 'Print stylesheets for long documents',
    k: 'research',
    a: 'Printing is a real reading mode for long documents, and it breaks in predictable, fixable ways.',
    f: [
      'A print stylesheet of forty lines — hide chrome, expand links as footnoted URLs, avoid breaking figures, restore underline semantics — took the printed chapter from broken to book-like, and print exports became a documented feature instead of an accident.',
      'The two hard problems were page breaks and orphans: headings acquired break-after protection, figures break-inside protection, and paragraphs orphan/widow control, all as declarative rules the browser honors better than any script could.',
      'Usage justified the effort: the print stylesheet tripled in value once PDF export reused it, which the team had not planned and now cites as the reason print support belongs in the base system rather than the backlog.',
    ],
    w: 'Print support is forty declarative lines that also power export paths; the genericity is the argument, not the paper.',
    r: 'Write the forty lines, protect breaks declaratively, and let PDF export inherit the work.',
  },
  {
    t: 'Digest: accessible motion and its exceptions',
    k: 'digest',
    a: 'A digest of motion policies that survived both accessibility review and product review.',
    f: [
      'Every surviving policy began with the reduction: motion honors the system-level reduced-motion preference first, and no product decision overrides it — the digest found this single rule resolves most disputes before they start.',
      'The surviving animations clustered in the sub-two-hundred-millisecond band for transitions and used opacity and transform only, properties that composite without layout and that reduced-motion styles can flatten cleanly.',
      'The exception pattern that passed review was motion-as-information — a progress arc, a collapse that shows where content went — which accessibility reviews endorsed precisely because it communicated rather than decorated.',
    ],
    w: 'Motion policy is one environmental rule plus a whitelist of communicative exceptions; everything else is decoration negotiating with audits.',
    r: 'Honor the preference absolutely, keep transitions short and compositor-only, and allow motion only when it carries information.',
  },
  {
    t: 'Keyboard-first navigation for dense surfaces',
    k: 'research',
    a: 'A dense library surface that cannot be driven from the keyboard is a surface only half-built.',
    f: [
      'We mapped the library to a keyboard model — focus order matching reading order, roving tabindex within lists, documented shortcuts for the five most common actions — and keyboard-only session completion went from impossible to parity.',
      'The roving-tabindex pattern carried the dense lists: one tab stop per list, arrows within, and the restoration of focus to the active row after navigation, without which every interaction returned users to the top of the page.',
      'The shortcuts that mattered were boring — open, search, select, escape, help — and the help overlay documenting them became the most consulted single element on the surface by keyboard session metrics.',
    ],
    w: "Keyboard support is a navigation model, not a tab-order checkbox, and roving tabindex is the model's load-bearing pattern.",
    r: 'Match focus to reading order, rove within lists, restore focus after actions, and document the boring shortcuts prominently.',
  },
  {
    t: 'Skeleton states that tell the truth',
    k: 'research',
    a: 'A skeleton is a promise about shape; honoring it is the difference between feedback and fraud.',
    f: [
      'We audited skeleton states against final layouts and found shape drift on three surfaces — skeletons promising lists that rendered tables — and users described the mismatch as the app "changing its mind", a trust cost out of proportion to the rendering detail.',
      'The discipline that held: skeletons generated from the same layout components as the final state, variant-matched, so drift became structurally impossible rather than vigilance-dependent.',
      'Timing rules completed the honesty: skeletons under four hundred milliseconds suppressed entirely (a flash of scaffolding reads as jank), and past three seconds skeletons graduated to progress statements with content.',
    ],
    w: 'Skeletons are layout promises with timing etiquette; deriving them from the real layout is the only durable honesty.',
    r: 'Generate skeletons from the final components, suppress the sub-four-hundred flash, and graduate to real progress past three seconds.',
  },
  {
    t: 'Digest: typography and rendering reading list',
    k: 'digest',
    a: "A closing digest of the quarter's type-and-rendering writing.",
    f: [
      'The type-journal interview belongs in every design-systems onboarding: one maintainer, eight sizes, two weights, and a written reason for every change the system has ever made.',
      'The interaction-latency thresholds piece consolidates the perceptual deadlines with field data, and its acknowledgment-engineering framing has already reshaped two roadmaps in our orbit.',
      "The print-stylesheets argument — forty lines that power PDF export — is the quarter's best effort-to-value ratio and closes the digest's theme: boring, measured decisions compounding into systems that last.",
    ],
    w: 'Typography and rendering reward the same virtue as the rest of this corpus: measured decisions, written down, enforced by harnesses.',
    r: 'Read the interview for restraint, the thresholds piece for targets, and the print piece for the forty lines you should have written already.',
  },
];

// F9 — sandboxing, secrets & trust (n≈180..200)
const F9_SPECS: FamilySpec[] = [
  {
    t: 'Principle of least privilege for tool fleets',
    k: 'research',
    a: 'Every tool granted to an automated agent is a capability someone will eventually abuse by accident.',
    f: [
      "We audited a fleet's tool grants and found the median agent holding write access to resources its task description never mentioned; narrowing grants to task-shaped roles cut the fleet's blast radius by an order of magnitude on paper and by one real incident in practice.",
      'The near-miss was prosaic: an agent with a legacy broad grant wrote to the wrong target during a routine task, and the only thing that contained it was the narrowed role it had just been migrated into — the audit paid for itself a week later.',
      'Grant review became a lifecycle event: roles expire with the task they serve, and renewal requires the same justification as the original grant, which turned capability sprawl from an archive into an exception list.',
    ],
    w: 'Least privilege is administrative overhead per capability, repaid the first time an accident meets a boundary that says no.',
    r: 'Scope roles to tasks, expire grants with them, and treat broad-capability holdouts as incidents that have not happened yet.',
  },
  {
    t: 'Secret rotation without downtime',
    k: 'research',
    a: 'A secret you cannot rotate cheaply is a secret you will not rotate at all.',
    f: [
      'We introduced dual-secret windows — new credential issued and valid alongside the old, old credential revoked only after zero-usage telemetry over a full business cycle — and rotation went from a quarterly outage risk to a boring afternoon.',
      'The zero-usage telemetry was the load-bearing element: revoking on a calendar instead of on measured non-use twice broke integrations that had quietly cached the old credential past their configured lifetime.',
      'The rotation runbook shrank to a checklist after the third cycle, and the checklist\'s most consulted line remains "confirm the zero-usage graph", which the team regards as the entire discipline in six words.',
    ],
    w: 'Rotation is an observability problem wearing an operations costume; revocation decisions belong to telemetry, not calendars.',
    r: 'Issue in pairs, revoke on measured zero-use, and write the six-word checklist line at the top of the runbook.',
  },
  {
    t: 'Capability tokens scoped to actions',
    k: 'research',
    a: 'A bearer credential that can do anything will eventually do something, so scope the credential to the verb and object.',
    f: [
      'We moved tool invocations from ambient credentials to per-invocation capability tokens — action, target, expiry in the token itself — and the replay surface collapsed: a leaked token was good for one verb on one object for ten minutes.',
      "The tokens' short expiry made revocation almost unnecessary, and the audit log of capability minting became the authoritative record of what the system had ever been willing to do.",
      'The design cost was a minting service and clock discipline across the fleet, both of which the team had already built for other reasons; the digest of the migration called this the rare case where the prerequisite work was already done and nobody had noticed.',
    ],
    w: 'Capability tokens trade a minting service for a bounded blast radius per credential; the clock is part of the security model.',
    r: "Mint per action and object, expire in minutes, and treat the mint log as the system's autobiography.",
  },
  {
    t: 'Transcript: the over-granted agent review',
    k: 'transcript',
    a: 'A transcript of the review that followed an agent writing to a production-adjacent system it should never have reached.',
    f: [
      'The facts were sobering in their ordinariness: the agent held a fleet-default role inherited from a template, the task needed one read on one object, and the template granted a dozen verbs across three systems.',
      "The review traced the template's lineage through three generations of copy-paste, each adding a permission for a task nobody remembered, arriving at a default nobody could justify line by line.",
      "The remediation was structural rather than heroic: templates now ship task-minimal by default, inheritance requires a diff against the parent, and the fleet-default role was deleted outright — the room's only unanimous decision.",
    ],
    w: 'Capability sprawl reproduces through templates; the fix is minimal defaults and diff-reviewed inheritance, not better intentions.',
    r: 'Ship task-minimal templates, diff every inheritance, and delete fleet defaults before someone inherits them meaningfully.',
  },
  {
    t: 'Digest: sandbox escape lessons',
    k: 'digest',
    a: 'A digest of published sandbox escapes and the properties that would have prevented each.',
    f: [
      'The escapes cluster by seam: filesystem paths that escaped their roots, environment variables that leaked ambient credentials, and interpreters that were never meant to be exposed, exposed.',
      'The preventive properties are correspondingly boring: allowlists over denylists, path canonicalization before containment checks, and credential starvation inside sandboxes — an environment with nothing to leak cannot leak it.',
      "The digest's recurring embarassment is time: every escape had been possible for years, found by the first outsider who looked, and the write-ups converge on continuous adversarial review as the only posture that ages at all.",
    ],
    w: 'Sandbox integrity is allowlists, canonicalization, and starvation; denylists are wishful thinking with a config file.',
    r: 'Allowlist, canonicalize, starve the sandbox of credentials, and pay for adversarial review before the first outsider offers it free.',
  },
  {
    t: 'Environment hygiene: the credential-bearing variable',
    k: 'research',
    a: 'Environment variables are the most convenient secret channel and the most leak-prone, because everything dumps them.',
    f: [
      'An audit of crash-report and debugging-tool output found environment variables — including two live credentials — in four separate telemetry streams; the credentials had been there long enough to have rotated twice without ever being removed from the environment.',
      'The remediation was channel discipline: secrets enter as explicit configuration, never as ambient environment, and the runtime strips credential-shaped variables from child processes and crash collectors by default.',
      'The lint rule that held the line rejects reads of credential-shaped environment names outside the configuration loader, which converted the discipline from a memo into a build failure.',
    ],
    w: 'Ambient credentials leak through every diagnostic surface you have; explicit configuration has exactly the leak surface you build for it.',
    r: 'Load secrets explicitly, strip the environment you hand to children and collectors, and lint so the memo cannot rot.',
  },
  {
    t: 'Supply-chain pinning for small fleets',
    k: 'research',
    a: 'Dependency pinning is unglamorous insurance whose premium is tiny until the day it is not.',
    f: [
      "We pinned every dependency to content hashes and the build refused anything else; three months in, a compromised release of a transitive dependency hit the ecosystem and the fleet's builds simply did not pick it up.",
      "The pin file's review became the security surface: every unlock is a PR naming the dependency, the change, and the reason, which reads as ceremony until the afternoon it reads as an audit trail.",
      'The cost was real but bounded — updates arrive a deliberate PR at a time — and the team measured the overhead at roughly twenty minutes a week against the one afternoon it demonstrably saved.',
    ],
    w: 'Content pinning trades update convenience for reproducibility and a written reason for every change; the convenience was mostly serving attackers.',
    r: 'Pin to content, unlock by reviewed PR, and budget the twenty minutes as the premium on the policy.',
  },
  {
    t: 'Interview: trusting your own automation',
    k: 'transcript',
    a: 'An interview with an operator who was asked when they last personally verified what their automation does.',
    f: [
      "The operator's answer was a schedule: every capability-bearing change is reviewed by a human, every grant expires, and every quarter they run a capability audit that lists what the automation can do today versus last quarter.",
      'The diff between quarters is the artifact they trust most: capabilities only ever shrink unexpectedly, and growth without a matching decision is the smell that something inherited something.',
      "The interview closes on the operator's rule for new automation: it starts able to do less than its task requires, and earns the missing capabilities one reviewed grant at a time.",
    ],
    w: 'Trust in automation is a ledger of capabilities with reasons attached; the quarterly diff is how you read the ledger honestly.',
    r: 'Review capability changes as changes, expire everything, diff the fleet quarterly, and make automation earn its grants like a new hire.',
  },
  {
    t: 'Digest: key management for the rest of us',
    k: 'digest',
    a: 'A digest of key-management practice sized for teams without a security department.',
    f: [
      "The digest's floor is achievable by any team: keys in a manager, never in the repository, rotation on the dual-secret pattern, and per-service identities so that no key is shared by two systems.",
      'Per-service identities earned the most emphasis: the shared-key habit destroys attribution, and every incident review in the digest spends its first hour asking which system a key belonged to — a question per-service keys answer before it is asked.',
      'The ceiling practices — hardware-backed storage, automated rotation pipelines — appeared in the digest mostly as cautionary tales of half-adoption: a rotation pipeline that half-works is worse than a runbook that fully does.',
    ],
    w: 'Key management at small scale is four boring practices done completely; half-adopted sophistication is the real vulnerability.',
    r: 'Adopt the floor completely before touching the ceiling, give every service its own identity, and prefer working runbooks to half-built pipelines.',
  },
  {
    t: 'Auditing least privilege at scale',
    k: 'research',
    a: 'Least privilege decays silently; auditing it is a measurement problem with a periodic table attached.',
    f: [
      'We instrumented capability usage — every grant, every actual exercise of it — and the gap was the audit: forty percent of granted capabilities had not been exercised in ninety days and were, by any honest reading, dead weight with risk attached.',
      'The usage telemetry made grants falsifiable: a renewal argument had to survive "you have not used this since it was granted", and most did not, which is the system working.',
      "The audit's second-order finding was temporal: task-shaped grants saw ninety-plus percent usage, while role-inherited grants saw under half, which redirected the remediation energy from revocation to template design.",
    ],
    w: "Usage telemetry converts privilege from an opinion into a measurement; unexercised capability is the audit's entire product.",
    r: 'Instrument exercise of every grant, renew against usage data, and fix the templates that manufacture dead capability.',
  },
  {
    t: 'Transcript: the leaked token drill',
    k: 'transcript',
    a: "A transcript of the team's first rehearsed leaked-credential drill, from detection to all-clear.",
    f: [
      'The drill clock said forty-one minutes from simulated detection to revocation complete across three systems, and the room opened by calling that number disappointing — the previous unrehearsed estimate had been two days.',
      "The runbook gaps the drill exposed were procedural rather than technical: nobody knew who owned the second system's revocation path, and the discovery cost eleven of the forty-one minutes.",
      'The second drill, three weeks later, ran in nineteen minutes with owners named in the runbook, and the team set the standing target at fifteen — a number the transcript notes is only reachable because the first drill was allowed to be embarrassing.',
    ],
    w: 'Incident readiness is a rehearsal artifact; the runbook you have not drilled is a poem about security.',
    r: 'Drill quarterly, name owners in the runbook, publish the embarrassing first number, and let the second number be the point.',
  },
  {
    t: 'Deny-by-default network policies',
    k: 'research',
    a: 'A service that can reach anything eventually will, so the network should say no by default and yes by reviewed exception.',
    f: [
      "We moved the fleet to deny-by-default egress with per-service allowlists, and the first week's failures were the audit: four services were reaching dependencies nobody could explain, two of them beyond the organization entirely.",
      'The allowlists became living documentation of the real architecture — the diagram that had drifted from reality was replaced by the policy file, which could not drift because enforcement would notice.',
      'The operational cost was the exception workflow: new integrations waited on allowlist PRs, averaging a day, which the team accepted as the price of a network posture whose questions all have written answers.',
    ],
    w: 'Deny-by-default trades integration agility for an architecture that cannot lie to you; the allowlist is the documentation.',
    r: 'Deny by default, allowlist by reviewed PR, and treat every surprise failure as the audit discovering your real architecture.',
  },
  {
    t: 'Digest: trust-boundary documentation',
    k: 'digest',
    a: 'A digest of practices for documenting where the trust boundaries actually are.',
    f: [
      'The best practice in the digest is the boundary inventory: one file listing every trust boundary, what crosses it, and what enforces the crossing — teams report the file is wrong when first written, which is the point of writing it.',
      'The second practice is boundary labeling in code review: changes that cross a boundary require a second reviewer from the owning side, a rule that has caught more design regressions than any tooling in the digest.',
      'The digest closes on the anti-pattern: trust boundaries documented only in architecture diagrams age into fiction within a quarter, while boundaries enforced in policy files cannot age because drift breaks things.',
    ],
    w: 'Trust boundaries belong in enforced artifacts, not diagrams; fiction is what unmaintained diagrams become.',
    r: 'Inventory the boundaries, label the crossing PRs, and move every boundary from the diagram into something that says no.',
  },
  {
    t: 'Confused-deputy defenses for tool systems',
    k: 'research',
    a: 'A privileged tool acting on inputs from a less-trusted source is a confused deputy, and the defense is passing authority with the request.',
    f: [
      "We found the pattern in two tools that accepted object references from callers and acted with the tool's full privileges on whatever the reference resolved to — the caller's permission to touch that object was never consulted.",
      "The fix was capability-carrying requests: references arrive as capabilities minted for the caller, so the tool's privilege can only be spent on objects the caller could already touch, and the deputy's confusion becomes structurally impossible.",
      'The migration surfaced one legitimate workflow that depended on the deputy behavior — an administrator script — which now mints capabilities explicitly, and its minting audit line is the paper trail the old design never had.',
    ],
    w: 'Confused deputies are an authority-passing bug; capabilities in the request are the fix that does not depend on vigilance.',
    r: "Carry authority with the request, validate the caller's reach before spending the tool's, and audit the explicit mints that remain.",
  },
  {
    t: 'Rate limiting as a security control',
    k: 'research',
    a: 'Rate limits are usually filed under capacity, but they are the control that makes brute force and scraping economic decisions instead of foregone conclusions.',
    f: [
      'We classified our endpoints by abuse mode — credential attempts, enumeration, scraping, resource exhaustion — and set limits per class rather than per endpoint, which closed gaps the uniform policy had left at the seams between endpoints.',
      "The enumeration finding was the audit's sharpest: an endpoint family that individually looked safe allowed object-existence probing in aggregate, and only a class-level limit across the family closed it.",
      'Limits communicated their existence honestly — responses named the policy and the retry deadline — which reduced abusive retry pressure measurably, because most abuse is automated software making the same rational choices yours does.',
    ],
    w: 'Rate limiting is an economics control; per-class limits with honest responses beat per-endpoint uniformity and silent throttling.',
    r: 'Limit by abuse class, aggregate across endpoint families, and tell the automated caller the deal — rational adversaries read the signage.',
  },
  {
    t: 'Digest: security reading list for platform teams',
    k: 'digest',
    a: "A closing digest of the quarter's security writing aimed at builders, not specialists.",
    f: [
      "The leaked-token drill transcript is the digest's most-recommended piece: forty-one embarrassing minutes converted into a nineteen-minute capability, with the runbook gaps named and the standing target published.",
      'The capability-token migration write-up pairs well with the confused-deputy piece: together they cover the authority-passing model end to end, with the mint-audit framing that makes the design auditable rather than merely correct.',
      "On posture, the deny-by-default egress article — the one where the allowlist replaced the architecture diagram — articulates the quarter's thesis in a sentence: enforced artifacts cannot drift into fiction.",
    ],
    w: "Security writing for builders is converging on rehearsal, capability discipline, and enforced artifacts; the specialists' literature can wait for the basics to be done.",
    r: 'Run the drill, pass authority in capabilities, deny by default, and read the two pairing pieces in one sitting.',
  },
];

// F10 — personal archives & knowledge systems (top-up to exactly 181)
const F10_SPECS: FamilySpec[] = [
  {
    t: 'Naming conventions that keep an archive findable',
    k: 'research',
    a: 'Retrieval quality starts at capture time, and capture time is mostly a naming decision.',
    f: [
      'We audited a five-year personal archive and found retrieval failures dominated by naming drift: the same concept appearing under four titles defeated both lexical and semantic search until a convention merged them.',
      'The convention that held is source-first and date-second — what it is, where it came from, when — with a controlled vocabulary of twenty terms that every title draws from, kept in a file the archive itself links.',
      'Enforcement was cultural rather than tooling: a monthly fifteen-minute rename pass, guided by search-failure notes captured during the month, kept drift from accumulating into archaeology.',
    ],
    w: 'Naming conventions cost a small recurring discipline and buy an archive whose search engine has something to find.',
    r: 'Draw titles from a controlled vocabulary, capture search failures as rename tickets, and spend fifteen minutes a month before drift becomes archaeology.',
  },
  {
    t: 'Daily notes as the spine of a personal archive',
    k: 'research',
    a: 'The daily note is the one surface guaranteed to exist every day, which makes it the natural spine everything else links from.',
    f: [
      "Our analysis of link structure showed daily notes becoming the archive's connective tissue: items surfaced through date-linked references were found twice as often as items linked only by topic.",
      "The failure mode is treating the daily note as a journal to be written beautifully; the durable pattern is the daily note as an index — short, link-heavy, prose-light — that costs ninety seconds at day's end.",
      'Search behavior followed the structure: queries resolved by date-adjacency (what was around when I captured this) outperformed topic-only queries for anything older than six months.',
    ],
    w: 'The daily note trades polish for existence; an ugly index that exists nightly beats a beautiful one that exists occasionally.',
    r: 'Index, do not journal; link everything captured that day; and let the ninety-second habit compound while prose ambitions wait.',
  },
  {
    t: 'Transcript: the great archive reorganization',
    k: 'transcript',
    a: 'A transcript of the two-week reorganization of a fifteen-year personal archive.',
    f: [
      'The reorganization started from link analysis rather than folder instinct: the most-referenced notes became hubs, and the folder tree — which had grown to eleven levels — was flattened to three with links carrying the depth.',
      'The contentious decision was deleting: four thousand orphan notes with no inbound links and no reads in three years were archived away rather than kept in the working set, and the search index measurably sharpened afterward.',
      'The lesson the transcript keeps returning to: the reorganization succeeded because it was driven by usage telemetry — reference counts and read dates — rather than by a taxonomy drawn on a whiteboard.',
    ],
    w: 'Reorganizations driven by usage survive; reorganizations driven by taste repeat themselves every two years.',
    r: 'Flatten toward links, delete or exile the unread, and let reference counts draw the structure.',
  },
  {
    t: 'Digest: what makes a note findable later',
    k: 'digest',
    a: 'A digest of findings on note findability across three personal archives.',
    f: [
      "All three analyses agree on the strongest predictor of future findability: the note's first sentence, because it is what both the future reader and every search surface actually samples.",
      'Context beats completeness: notes that recorded where a fact came from and what it was for were found and trusted years later, while more thorough notes without provenance were found and distrusted.',
      'Surprisingly weak: tags. All three archives saw tag vocabularies inflate until tags stopped discriminating, and all three now treat tags as a coarse shelf rather than a retrieval mechanism.',
    ],
    w: 'Findability is a first-sentence and provenance discipline; elaboration is for the reader you already have, not the search you will become.',
    r: 'Write the first sentence for future search, record provenance always, and let tags stay coarse enough to stay honest.',
  },
  {
    t: 'Source fidelity in a mixed-media archive',
    k: 'research',
    a: 'An archive that clips, quotes, and paraphrases needs one rule about what the original actually said.',
    f: [
      'We adopted quote-first capture: every clipped item keeps a verbatim span from the source beside any paraphrase, and the paraphrase is visually subordinate to the span it claims to summarize.',
      'The rule paid for itself in trust: paraphrases written at capture time drifted from their sources measurably when re-read a year later, and the verbatim span was the only reliable anchor for what was actually said.',
      'Mixed media complicated fidelity — audio and video needed transcript spans with timestamps, which cost capture effort and bought the same anchor; the archive treats an unanchored paraphrase as a rumor, not a source.',
    ],
    w: 'Fidelity costs capture discipline and buys an archive you can cite to yourself without wincing.',
    r: 'Capture the verbatim span first, paraphrase second, timestamp the media, and treat unanchored summaries as rumors.',
  },
  {
    t: 'Spaced re-surfacing for an archive you own',
    k: 'research',
    a: 'An archive that only answers queries is a filing cabinet; resurfacing turns it into a memory.',
    f: [
      'We added a lightweight resurfacing queue — three items a day, weighted toward notes unreferenced for six months — and measured a doubling of inter-note links as resurfaced items got woven back into current work.',
      'The weighting was the whole design: pure recency resurfaces what you already know, pure age resurfaces noise, and the six-month-plus-unreferenced band surfaced exactly the items the archive had quietly forgotten.',
      'The cost was calibration: three a day stayed a pleasure, ten a day became homework, and the queue learned to skip items the user marked irrelevant without demoting their neighbors.',
    ],
    w: 'Resurfacing is a recommendation system with a tiny budget; the weighting curve matters more than the volume.',
    r: 'Resurface three a day, weight for forgotten-but-once-useful, and keep the queue beneath the homework threshold.',
  },
  {
    t: 'Interview: fifteen years of one archive',
    k: 'transcript',
    a: 'An interview with the longest-running personal archive we know of, maintained by its original owner.',
    f: [
      'The owner attributes longevity to format conservatism: plain text with links for the entire run, with every fancier format adopted only as a view over the plain text rather than a replacement for it.',
      "Fifteen years produced exactly two structural conventions — the date spine and the controlled title vocabulary — and the owner regards that scarcity as the archive's constitution.",
      "The interview's best exchange: asked what he would delete from the archive's history, the owner said the two years of elaborate categorization in the middle, which cost the most effort and retrieved the least.",
    ],
    w: 'Archive longevity is a conservatism story: plain foundations, few conventions, and views rather than migrations.',
    r: 'Keep the substrate plain, the conventions few, and treat every elaborate scheme as a view you can delete without loss.',
  },
  {
    t: 'Digest: archive reading list',
    k: 'digest',
    a: "A digest of the quarter's writing on personal knowledge systems.",
    f: [
      'The daily-note-as-spine analysis, with its link-structure numbers, is the piece most worth an hour: it converts a journaling aesthetic into an indexing argument.',
      'The reorganization transcript pairs beautifully with the findability digest: one shows usage telemetry driving structure, the other shows first sentences and provenance driving retrieval — together, capture and structure are covered.',
      'The source-fidelity piece closes the loop on trust: verbatim spans as the anchor for every paraphrase is a discipline teams adopt within a week of reading it.',
    ],
    w: "The genre's quarter consolidates around three disciplines — spine, provenance, usage-driven structure — and away from tooling debates entirely.",
    r: 'Read the spine piece for structure, the fidelity piece for capture, and skim any tooling essay guilt-free.',
  },
  {
    t: 'Archive integrity checks that run unattended',
    k: 'research',
    a: 'A personal archive fails silently — broken links, orphaned attachments, divergent titles — unless something checks.',
    f: [
      'A nightly integrity script checks three invariants — links resolve, attachments exist, every note has a title from the vocabulary — and writes failures into a note the archive itself surfaces; within a month of adoption, the broken-link count went from four hundred to single digits and stayed there.',
      'The fourth invariant proved decisive after an incident: content hashes for every attachment, checked against the source blob store, caught a silent storage migration that had corrupted two dozen PDFs before anything user-visible noticed.',
      "The script runs in under a minute and its output note doubles as the maintenance log, which means the archive's health history is itself archived — the recursion the author admits was an accident they now defend on purpose.",
    ],
    w: 'Integrity checking costs a minute a night and buys the difference between an archive and a belief system.',
    r: 'Check links, attachments, titles, and hashes nightly, and let the failure note become the maintenance log.',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Assembly — families become documents with contiguous ns starting at 39
// (ns 20..38 are the neighbor, paraphrases, and serving cluster above).
// The count assertion fails at import time if the corpus is not exactly the
// 181 documents the seed's 200-document contract requires.
// ─────────────────────────────────────────────────────────────────────────────

function familyDocuments(
  n0: number,
  specs: FamilySpec[],
  frame: { theme: string; tradeoff: string; rule: string }
): SearchCorpusDocument[] {
  return specs.map((s, i) => ({
    n: n0 + i,
    title: s.t,
    category: s.k,
    body: `## ${s.t}

${s.a} ${frame.theme}

## What we found

${s.f[0]}

${s.f[1]}

${s.f[2]}

## Trade-offs

${s.w} ${frame.tradeoff}

## The working rule

${s.r} ${frame.rule}`,
  }));
}

let nextCorpusN = 39;
const familyDocs: SearchCorpusDocument[] = [];
const emitFamily = (
  specs: FamilySpec[],
  frame: { theme: string; tradeoff: string; rule: string }
) => {
  familyDocs.push(...familyDocuments(nextCorpusN, specs, frame));
  nextCorpusN += specs.length;
};

emitFamily(F1_SPECS, {
  theme: 'This note is part of our local-first sync series, written from the fleet we run.',
  tradeoff:
    'Every property described here was paid for once, in design, rather than many times in support.',
  rule: "The series' through-line: convergence, compaction, and cancellation are designed properties, not defaults.",
});
emitFamily(F2_SPECS, {
  theme:
    'This write-up comes from running retrieval over a personal-scale archive on device hardware.',
  tradeoff:
    'The numbers here are from real corpora, and the discipline travels better than the constants.',
  rule: 'Retrieval quality is decided as much at chunk and capture time as at rank time.',
});
emitFamily(F3_SPECS, {
  theme: 'This piece belongs to our agent-harness engineering series.',
  tradeoff:
    'The harness owns what the agent should not decide mid-flight; that split is the whole architecture.',
  rule: "The series' motto: boundaries and budgets first, cleverness second.",
});
emitFamily(F4_SPECS, {
  theme: 'This write-up is part of our evaluation-harness series.',
  tradeoff:
    'Gates that people actually run beat gates that impress on paper, every quarter, without exception.',
  rule: 'Runtime times trust is the only equation that matters in this genre.',
});
emitFamily(F5_SPECS, {
  theme: 'This note belongs to our observability practice series.',
  tradeoff:
    'Events are for investigations; anything that cannot name its investigation is expense.',
  rule: "The practice series' rule: one canonical event, boundaries instrumented, opinions alerted.",
});
emitFamily(F6_SPECS, {
  theme: 'This piece is part of our schema-and-migrations series.',
  tradeoff: 'The database is an enforcement partner, and every pattern here treats it that way.',
  rule: "The series' rule: facts as constraints, changes as expand-and-contract, rehearsals as evidence.",
});
emitFamily(F7_SPECS, {
  theme: 'This write-up belongs to our edge-networking series for devices that leave the building.',
  tradeoff:
    'Boring machinery, honestly measured, beats clever protocols on every network we have met.',
  rule: "The series' rule: queue durably, jitter fully, and trust checksums over optimism.",
});
emitFamily(F8_SPECS, {
  theme: 'This note is part of our rendering-and-typography series.',
  tradeoff: 'Measured decisions with harnesses age well; opinions redecorate quarterly.',
  rule: "The series' rule: identity before windowing, audits before treaties, thresholds before roadmaps.",
});
emitFamily(F9_SPECS, {
  theme: 'This piece belongs to our platform-security series for builders.',
  tradeoff: 'Security for small teams is boring practices done completely, rehearsed honestly.',
  rule: "The series' rule: least privilege, deny by default, drill the incident before it drills you.",
});
emitFamily(F10_SPECS, {
  theme: 'This note is part of our personal-archives series.',
  tradeoff: 'The disciplines here are small and recurring, which is exactly why they compound.',
  rule: "The series' rule: capture with provenance, structure from usage, check integrity nightly.",
});

const assembled: SearchCorpusDocument[] = [
  NEIGHBOR,
  ...PARAPHRASES,
  ...SERVING_CLUSTER,
  ...familyDocs,
];
if (assembled.length !== 181) {
  throw new Error(
    `search-corpus: expected exactly 181 authored documents, assembled ${assembled.length}`
  );
}
for (let i = 0; i < assembled.length; i++) {
  const expected = 20 + i;
  if (assembled[i]?.n !== expected) {
    throw new Error(
      `search-corpus: document at index ${i} has n=${assembled[i]?.n}, expected ${expected}`
    );
  }
}

/** The 181 authored search-corpus documents (n = 20..200). */
export const SEARCH_CORPUS_DOCUMENTS: readonly SearchCorpusDocument[] = Object.freeze(assembled);
