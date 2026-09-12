/**
 * OBS-02 Holocron OTLP export bridge.
 *
 * Production path: @mastra/otel-exporter → pinned Collector → Langfuse OTLP v4.
 * Legacy custom ingestion exporter is retired.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type {
  AnyExportedSpan,
  InitExporterOptions,
  TracingEvent,
} from '@mastra/core/observability';
import { TracingEventType } from '@mastra/core/observability';
import { BaseExporter, type BaseExporterConfig } from '@mastra/observability';
import { OtelExporter } from '@mastra/otel-exporter';
import {
  basicAuthHeader,
  HOLOCRON_ATTRIBUTE_ALLOWLIST,
  HOLOCRON_SERVICE_NAME,
  type LangfuseConfigFromEnv,
  readLangfuseConfigFromEnv,
  readObservabilityConfig,
} from './config.ts';
import {
  classifyExportError,
  ExportFailureCode,
  type ExportFailureCodeName,
  flushWithDeadline,
  recordExportFailure,
  recordExportSuccess,
} from './export-health.ts';
import { filterAllowlistedAttributes, REDACTION_TOKEN, redactForExport } from './redaction.ts';

export {
  HOLOCRON_SERVICE_NAME,
  type LangfuseConfigFromEnv,
  readLangfuseConfigFromEnv,
} from './config.ts';
export { ExportFailureCode } from './export-health.ts';
export { REDACTION_TOKEN, redactForExport } from './redaction.ts';

/** @deprecated OBS-02 terminal codes replace LANGFUSE_EXPORT_FAILED. */
export const LANGFUSE_EXPORT_FAILED = ExportFailureCode.LANGFUSE_UNREACHABLE;

export class LangfuseExportError extends Error {
  readonly code: ExportFailureCodeName;
  constructor(
    message: string,
    override readonly cause?: unknown,
    code: ExportFailureCodeName = ExportFailureCode.LANGFUSE_UNREACHABLE
  ) {
    super(message);
    this.name = 'LangfuseExportError';
    this.code = code;
  }
}

export type OtelBridgeConfig = BaseExporterConfig & {
  collectorUrl?: string;
  publicKey?: string;
  secretKey?: string;
  baseUrl?: string;
  serviceName?: string;
  /** Soft by default — external sink failure must not take missions down. */
  failOnExportError?: boolean;
};

export type LangfuseExportStatus = {
  ok: boolean;
  errorCode: ExportFailureCodeName | null;
  errorMessage: string | null;
  exportedEvents: number;
  lastFlushAt: string | null;
  baseUrl: string | null;
  collectorUrl: string | null;
};

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function iso(d: Date | string | undefined | null): string {
  if (!d) return new Date().toISOString();
  if (typeof d === 'string') return d;
  return d.toISOString();
}

/**
 * Mission/backup bridge over OtelExporter.
 * Buffers SPAN_ENDED events and flushes through the Collector; never posts
 * to legacy-ingestion-endpoint.
 */
export class HolocronOtelBridge extends BaseExporter {
  name = 'holocron-otel-exporter';

  readonly publicKey: string | undefined;
  readonly secretKey: string | undefined;
  readonly baseUrl: string | undefined;
  readonly collectorUrl: string;
  readonly serviceName: string;
  readonly failOnExportError: boolean;

  #otel: OtelExporter;
  #buffer: TracingEvent[] = [];
  #exportedEvents = 0;
  #lastFlushAt: string | null = null;
  #lastError: string | null = null;
  #exportFailed = false;
  #lastFailureCode: ExportFailureCodeName | null = null;
  #serviceNameFromInit: string | undefined;
  #initialized = false;

  constructor(config: OtelBridgeConfig = {}) {
    super(config);
    const obs = readObservabilityConfig();
    this.publicKey = config.publicKey ?? obs.langfusePublicKey ?? undefined;
    this.secretKey = config.secretKey ?? obs.langfuseSecretKey ?? undefined;
    const rawBase = config.baseUrl ?? obs.langfuseBaseUrl ?? undefined;
    this.baseUrl = rawBase ? stripTrailingSlash(rawBase) : undefined;
    this.collectorUrl = stripTrailingSlash(config.collectorUrl ?? obs.otelCollectorUrl);
    this.serviceName = config.serviceName ?? HOLOCRON_SERVICE_NAME;
    this.failOnExportError = config.failOnExportError === true;

    this.#otel = new OtelExporter({
      provider: {
        custom: {
          endpoint: this.collectorUrl,
          protocol: 'http/json',
          headers: {},
        },
      },
      timeout: 10_000,
      batchSize: 16,
      signals: { traces: true, logs: false },
      logger: config.logger,
      logLevel:
        config.logLevel === 'debug' || config.logLevel === 'info' || config.logLevel === 'warn'
          ? config.logLevel
          : 'error',
    });
  }

  override init(options: InitExporterOptions): void {
    this.#serviceNameFromInit = options.config?.serviceName;
    this.#otel.init(options);
    this.#initialized = true;
  }

  get resolvedServiceName(): string {
    return this.#serviceNameFromInit ?? this.serviceName;
  }

  get exportFailed(): boolean {
    return this.#exportFailed || this.isDisabled;
  }

  get lastError(): string | null {
    return this.#lastError;
  }

  getStatus(): LangfuseExportStatus {
    return {
      ok: !this.#exportFailed && !this.isDisabled,
      errorCode: this.#exportFailed
        ? (this.#lastFailureCode ?? ExportFailureCode.LANGFUSE_UNREACHABLE)
        : null,
      errorMessage: this.#lastError,
      exportedEvents: this.#exportedEvents,
      lastFlushAt: this.#lastFlushAt,
      baseUrl: this.baseUrl ?? null,
      collectorUrl: this.collectorUrl,
    };
  }

  protected async _exportTracingEvent(event: TracingEvent): Promise<void> {
    if (event.type !== TracingEventType.SPAN_ENDED) return;
    const span = event.exportedSpan;
    if (!span) return;
    this.#buffer.push({
      type: TracingEventType.SPAN_ENDED,
      exportedSpan: this.#sanitizeSpan(span),
    });
  }

  #sanitizeSpan(span: AnyExportedSpan): AnyExportedSpan {
    const metadata = filterAllowlistedAttributes(
      redactForExport({
        ...(span.metadata ?? {}),
        serviceName: this.resolvedServiceName,
        spanType: span.type,
        isRootSpan: span.isRootSpan === true,
      }) as Record<string, unknown>,
      HOLOCRON_ATTRIBUTE_ALLOWLIST
    );
    return {
      ...span,
      metadata,
      input: redactForExport(span.input),
      output: redactForExport(span.output),
      attributes: span.attributes
        ? (filterAllowlistedAttributes(
            redactForExport(span.attributes as Record<string, unknown>) as Record<string, unknown>,
            HOLOCRON_ATTRIBUTE_ALLOWLIST
          ) as typeof span.attributes)
        : span.attributes,
    };
  }

  /**
   * Flush buffered spans through OtelExporter → Collector.
   * Failures set degraded status; only throw when failOnExportError is true.
   */
  override async flush(): Promise<void> {
    if (!this.#initialized) {
      this.#otel.init({
        config: { serviceName: this.resolvedServiceName },
      } as InitExporterOptions);
      this.#initialized = true;
    }

    const batch = this.#buffer.splice(0, this.#buffer.length);
    try {
      for (const event of batch) {
        await this.#otel.exportTracingEvent(event);
      }
      await this.#otel.flush();
      this.#exportedEvents += batch.length;
      this.#lastFlushAt = new Date().toISOString();

      // Probe collector metrics reachability — informational only. The span
      // batch above was already accepted by the collector; the metrics URL
      // feeds readExportHealth() queue scraping, not the export path. A failed
      // probe must not report the export itself as failed.
      const cfg = readObservabilityConfig();
      const metrics = await fetch(cfg.otelCollectorMetricsUrl, {
        signal: AbortSignal.timeout(3000),
      }).catch(() => null);
      if (!metrics?.ok) {
        console.warn(
          JSON.stringify({
            event: 'langfuse_export_metrics_probe_failed',
            code: 'METRICS_PROBE_FAILED',
            message:
              'collector metrics endpoint unreachable after flush; spans were accepted by the collector',
            metricsUrl: cfg.otelCollectorMetricsUrl,
            serviceName: this.resolvedServiceName,
            lastFlushAt: this.#lastFlushAt,
          })
        );
      }

      // Bounded v2 confirmation when Langfuse credentials are present (retry briefly).
      if (this.baseUrl && this.publicKey && this.secretKey) {
        let v2: Response | null = null;
        for (let attempt = 0; attempt < 5; attempt++) {
          v2 = await fetch(`${this.baseUrl}/api/public/v2/observations?limit=1`, {
            headers: {
              Authorization: basicAuthHeader(this.publicKey, this.secretKey),
            },
            signal: AbortSignal.timeout(5000),
          }).catch(() => null);
          if (v2 && (v2.status === 200 || v2.status === 401 || v2.status === 403)) break;
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
        if (!v2 || (v2.status !== 200 && v2.status !== 401 && v2.status !== 403)) {
          this.#exportFailed = true;
          this.#lastFailureCode = ExportFailureCode.LANGFUSE_UNREACHABLE;
          this.#lastError = `Langfuse Observations API v2 unreachable (status=${v2?.status ?? 'fetch-failed'})`;
          recordExportFailure(ExportFailureCode.LANGFUSE_UNREACHABLE);
          console.warn(
            JSON.stringify({
              event: 'langfuse_export_v2_unreachable',
              code: ExportFailureCode.LANGFUSE_UNREACHABLE,
              message: this.#lastError,
              serviceName: this.resolvedServiceName,
            })
          );
          if (this.failOnExportError) {
            throw new LangfuseExportError(this.#lastError, undefined, this.#lastFailureCode);
          }
          return;
        }
        if (v2.status === 200) {
          recordExportSuccess();
        }
      } else {
        // Collector accepted flush; Langfuse identity not configured for v2 proof.
        recordExportSuccess();
      }

      this.#exportFailed = false;
      this.#lastError = null;
      this.#lastFailureCode = null;
    } catch (err) {
      if (err instanceof LangfuseExportError) throw err;
      const code = classifyExportError(err);
      this.#exportFailed = true;
      this.#lastFailureCode = code;
      this.#lastError = err instanceof Error ? err.message : String(err);
      this.#buffer.unshift(...batch);
      recordExportFailure(code);
      console.warn(
        JSON.stringify({
          event: 'langfuse_export_failed',
          code,
          message: this.#lastError,
          serviceName: this.resolvedServiceName,
          bufferedSpans: batch.length,
        })
      );
      if (this.failOnExportError) {
        throw new LangfuseExportError(this.#lastError, err, code);
      }
    }
  }

  /**
   * Process shutdown: bound the real exporter flush. Unflushed work surfaces as
   * EXPORT_FLUSH_TIMEOUT (or another terminal code) — never a silent green.
   */
  override async shutdown(deadlineMs = 5_000): Promise<void> {
    const result = await flushWithDeadline({
      deadlineMs,
      flush: () => this.flush(),
    });
    if (!result.ok) {
      this.#exportFailed = true;
      this.#lastFailureCode = result.terminalFailureCode;
      this.#lastError = `shutdown flush failed: ${result.terminalFailureCode} (${result.elapsedMs}ms)`;
    }
    try {
      await this.#otel.shutdown();
    } catch {
      // ignore otel teardown errors; export status already recorded
    }
  }

  /** Enqueue a pre-built SPAN_ENDED event (mission/backup instrumentation). */
  enqueueSpan(span: AnyExportedSpan): void {
    this.#buffer.push({
      type: TracingEventType.SPAN_ENDED,
      exportedSpan: this.#sanitizeSpan(span),
    });
  }
}

export type LangfuseExporterConfig = OtelBridgeConfig;

export function createOtelBridgeFromEnv(overrides: OtelBridgeConfig = {}): HolocronOtelBridge {
  const fromEnv = readLangfuseConfigFromEnv();
  const obs = readObservabilityConfig();
  return new HolocronOtelBridge({
    publicKey: overrides.publicKey ?? fromEnv?.publicKey,
    secretKey: overrides.secretKey ?? fromEnv?.secretKey,
    baseUrl: overrides.baseUrl ?? fromEnv?.baseUrl,
    collectorUrl: overrides.collectorUrl ?? obs.otelCollectorUrl,
    serviceName: overrides.serviceName ?? HOLOCRON_SERVICE_NAME,
    failOnExportError: overrides.failOnExportError === true,
    logger: overrides.logger,
    logLevel: overrides.logLevel,
  });
}

/** @deprecated use createOtelBridgeFromEnv */
export function createLangfuseExporterFromEnv(
  overrides: OtelBridgeConfig = {}
): HolocronOtelBridge {
  return createOtelBridgeFromEnv(overrides);
}

/**
 * Deployment identity attributes stamped on buffered spans (OBS remediation B2).
 *
 * The deployer injects HOLO_IMAGE_DIGEST / HOLO_SOURCE_REVISION into the
 * production container; the observability allowlist already admits
 * environment/releaseSha/imageDigest — this is the single place they get
 * populated so every exported span is filterable by release in Langfuse.
 */
export function deploymentSpanAttributes(env: NodeJS.ProcessEnv = process.env): {
  environment: string;
  releaseSha?: string;
  imageDigest?: string;
} {
  return {
    environment: env.HOLO_ENVIRONMENT ?? env.NODE_ENV ?? 'development',
    ...(env.HOLO_SOURCE_REVISION ? { releaseSha: env.HOLO_SOURCE_REVISION } : {}),
    ...(env.HOLO_IMAGE_DIGEST ? { imageDigest: env.HOLO_IMAGE_DIGEST } : {}),
  };
}

/** Token usage attached to generation spans (OBS remediation B5). */
export type SpanUsage = {
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  costUsd?: number | null;
};

/**
 * Mission span context (OBS remediation B3): one trace per mission run.
 *
 * While this context is bound (ALS), model-generation spans parent to
 * `rootSpanId` under the mission trace instead of minting per-call roots —
 * the mission runtime opens exactly one root span for the whole run with
 * real stage-nesting timing.
 */
export type MissionSpanContext = {
  runId: string;
  traceId: string;
  rootSpanId: string;
  sessionId: string;
};

const missionSpanContextAls = new AsyncLocalStorage<MissionSpanContext>();

/** Bind a mission span context for nested fleet calls. */
export function runWithMissionSpanContext<T>(
  context: MissionSpanContext,
  fn: () => Promise<T>
): Promise<T> {
  return missionSpanContextAls.run(context, fn);
}

export function getMissionSpanContext(): MissionSpanContext | undefined {
  return missionSpanContextAls.getStore();
}

/** Buffer the single mission-run root span (OBS B3). */
export function bufferMissionRootSpan(
  exporter: HolocronOtelBridge,
  args: {
    runId: string;
    traceId: string;
    sessionId?: string | null;
    startTime: Date;
    endTime: Date;
    status?: string | null;
    attempt?: number | null;
  }
): void {
  const deployment = deploymentSpanAttributes();
  exporter.enqueueSpan({
    id: randomUUID().replace(/-/g, '').slice(0, 16),
    traceId: args.traceId,
    name: 'research-mission',
    type: 'span',
    isRootSpan: true,
    sessionId: args.sessionId ?? args.runId,
    startTime: args.startTime,
    endTime: args.endTime,
    metadata: redactForExport({
      serviceName: exporter.resolvedServiceName,
      runId: args.runId,
      isRootSpan: true,
      spanType: 'mission_run',
      ...(args.status ? { status: args.status } : {}),
      ...(typeof args.attempt === 'number' ? { attempt: args.attempt } : {}),
      ...deployment,
    }) as Record<string, unknown>,
    tags: ['research-mission', exporter.resolvedServiceName],
  } as unknown as AnyExportedSpan);
}

function usageMetadata(usage: SpanUsage | undefined | null): Record<string, number> {
  if (!usage) return {};
  const flat: Record<string, number> = {};
  if (typeof usage.inputTokens === 'number') flat.usageInputTokens = usage.inputTokens;
  if (typeof usage.outputTokens === 'number') flat.usageOutputTokens = usage.outputTokens;
  if (typeof usage.totalTokens === 'number') flat.usageTotalTokens = usage.totalTokens;
  if (typeof usage.costUsd === 'number') flat.usageCostUsd = usage.costUsd;
  return flat;
}

/**
 * Buffer a mission root span + model-generation span for a real fleet call.
 */
export function bufferMissionModelCall(
  exporter: HolocronOtelBridge,
  args: {
    traceId: string;
    runId: string;
    /** Conversation/session identity (OBS B2): defaults to runId. */
    sessionId?: string | null;
    stepId?: string | null;
    name?: string;
    endpoint: string;
    modelId?: string | null;
    role?: string;
    callKind?: string;
    usage?: SpanUsage | null;
    startTime: Date;
    endTime: Date;
    input?: unknown;
    output?: unknown;
    status?: string;
  }
): void {
  const spanId = randomUUID().replace(/-/g, '').slice(0, 16);
  const rootId = randomUUID().replace(/-/g, '').slice(0, 16);
  // OBS B3: inside a mission span context, generations nest under the ONE
  // mission root span (real timing tree) instead of a per-call synthetic root.
  const missionCtx = getMissionSpanContext();
  const traceId = missionCtx?.traceId ?? args.traceId;
  // The bound mission context is authoritative for identity (B3): explicit
  // args are caller fallbacks for the standalone path.
  const sessionId = missionCtx?.sessionId ?? args.sessionId ?? args.runId;
  const parentSpanId = missionCtx ? missionCtx.rootSpanId : rootId;
  const deployment = deploymentSpanAttributes();
  const metadata = redactForExport({
    serviceName: exporter.resolvedServiceName,
    spanType: 'model_generation',
    endpoint: args.endpoint,
    model: args.modelId ?? undefined,
    role: args.role,
    runId: args.runId,
    stepId: args.stepId ?? undefined,
    callKind: args.callKind,
    status: args.status,
    ...deployment,
    ...usageMetadata(args.usage),
  }) as Record<string, unknown>;

  exporter.enqueueSpan({
    id: spanId,
    traceId,
    name: args.name ?? 'model_generation',
    type: 'model_generation',
    isRootSpan: false,
    parentSpanId,
    sessionId,
    startTime: args.startTime,
    endTime: args.endTime,
    metadata,
    input: redactForExport(args.input),
    output: redactForExport(args.output),
    attributes: { model: args.modelId ?? undefined },
    tags: ['research-mission', exporter.resolvedServiceName],
  } as unknown as AnyExportedSpan);

  // Standalone calls (no mission context) still emit a synthetic root so the
  // trace is visible in Langfuse; mission runs get exactly one real root.
  if (!missionCtx) {
    exporter.enqueueSpan({
      id: rootId,
      traceId: args.traceId,
      name: 'research-mission',
      type: 'span',
      isRootSpan: true,
      sessionId,
      startTime: args.startTime,
      endTime: args.endTime,
      metadata: redactForExport({
        serviceName: exporter.resolvedServiceName,
        runId: args.runId,
        isRootSpan: true,
        sessionId,
        ...deployment,
      }) as Record<string, unknown>,
      tags: ['research-mission', exporter.resolvedServiceName],
    } as unknown as AnyExportedSpan);
  }
}

/** Query observations via Langfuse Observations API v2 (not deprecated traces). */
export async function fetchLangfuseObservations(args: {
  traceId?: string;
  limit?: number;
  baseUrl?: string;
  publicKey?: string;
  secretKey?: string;
}): Promise<{ status: number; body: unknown }> {
  const cfg = readLangfuseConfigFromEnv();
  const baseUrl = stripTrailingSlash(args.baseUrl ?? cfg?.baseUrl ?? '');
  const publicKey = args.publicKey ?? cfg?.publicKey;
  const secretKey = args.secretKey ?? cfg?.secretKey;
  if (!baseUrl || !publicKey || !secretKey) {
    throw new LangfuseExportError('Cannot query Langfuse: missing baseUrl/credentials');
  }
  const qs = new URLSearchParams({ limit: String(args.limit ?? 50) });
  if (args.traceId) qs.set('traceId', args.traceId);
  const res = await fetch(`${baseUrl}/api/public/v2/observations?${qs.toString()}`, {
    headers: { Authorization: basicAuthHeader(publicKey, secretKey) },
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // raw
  }
  return { status: res.status, body };
}

/** @deprecated use fetchLangfuseObservations (v2). Kept for transitional callers. */
export async function fetchLangfuseTrace(args: {
  traceId: string;
  baseUrl?: string;
  publicKey?: string;
  secretKey?: string;
}): Promise<{ status: number; body: unknown }> {
  const obs = await fetchLangfuseObservations(args);
  if (obs.status !== 200 || !obs.body || typeof obs.body !== 'object') return obs;
  const data = ((obs.body as { data?: Array<Record<string, unknown>> }).data ?? []).filter(
    (o) => String(o.traceId ?? '') === args.traceId
  );
  if (data.length === 0) return { status: 404, body: { message: 'trace not found via v2' } };
  return {
    status: 200,
    body: {
      id: args.traceId,
      observations: data,
      metadata: data[0]?.metadata ?? {},
    },
  };
}

export { iso };
