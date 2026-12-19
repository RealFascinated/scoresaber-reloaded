import type { LanguageModelUsage, ProviderMetadata } from "ai";
import { Actor } from "prism-analytics-client";
import AnalyticsService from "../infra/analytics.service";
import { CHAT_PROVIDER_NAME } from "./chat-cost-extractor";

export type ChatRequestOutcome = "ok" | "aborted" | "error";
export type ChatRequestKind = "turn" | "title" | "compaction";

const USAGE_FIELDS = [
  "inputTokens",
  "outputTokens",
  "totalTokens",
  "cachedInputTokens",
  "reasoningTokens",
] as const;

type UsageField = (typeof USAGE_FIELDS)[number];

/**
 * Sums the usage and cost of the model calls of one chat request.
 */
export class ChatUsageTotals {
  private readonly totals: Partial<Record<UsageField, number>> = {};
  private costUsd: number | undefined;
  private calls = 0;

  public get steps() {
    return this.calls;
  }

  /**
   * Adds the usage of a finished model call.
   */
  public add(usage: LanguageModelUsage, providerMetadata?: ProviderMetadata) {
    this.calls++;
    const cost = providerMetadata?.[CHAT_PROVIDER_NAME]?.cost;
    if (typeof cost === "number") {
      this.costUsd = (this.costUsd ?? 0) + cost;
    }
    const values = {
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      totalTokens: usage.totalTokens,
      cachedInputTokens: usage.inputTokenDetails.cacheReadTokens,
      reasoningTokens: usage.outputTokenDetails.reasoningTokens,
    } satisfies Record<UsageField, number | undefined>;
    for (const field of USAGE_FIELDS) {
      const value = values[field];
      if (value !== undefined) {
        this.totals[field] = (this.totals[field] ?? 0) + value;
      }
    }
  }

  /**
   * Gets the token totals and cost, leaving out whatever no call reported.
   */
  public toProperties() {
    return {
      ...this.totals,
      ...(this.costUsd === undefined ? {} : { costUsd: this.costUsd }),
    };
  }
}

/**
 * Accumulates the usage of the model steps of one LLM request (a chat turn, a title call or a
 * compaction call) and reports it as a single `chat_request` analytics event, so aborted and failed
 * requests still count the steps that finished.
 */
export class ChatRequestAnalytics {
  private readonly totals = new ChatUsageTotals();
  private readonly startedAt = performance.now();
  private readonly actor: Actor;
  private reported = false;

  constructor(
    private readonly kind: ChatRequestKind,
    actorId: string,
    private readonly turnId: string,
    private readonly model: string
  ) {
    this.actor = new Actor("actor", actorId);
  }

  /**
   * Adds the usage of a finished model step.
   */
  public addStep(usage: LanguageModelUsage, providerMetadata?: ProviderMetadata) {
    this.totals.add(usage, providerMetadata);
  }

  /**
   * Emits the `chat_request` event exactly once. Never blocks the caller; requests without any
   * reported usage are skipped.
   */
  public report(outcome: ChatRequestOutcome) {
    if (this.reported) {
      return;
    }
    this.reported = true;
    if (this.totals.steps === 0) {
      return;
    }
    AnalyticsService.track("chat_request", {
      actor: this.actor,
      value: Math.round(performance.now() - this.startedAt),
      properties: {
        kind: this.kind,
        turnId: this.turnId,
        ...this.totals.toProperties(),
        model: this.model,
        outcome,
        steps: this.totals.steps,
      },
    });
  }
}
