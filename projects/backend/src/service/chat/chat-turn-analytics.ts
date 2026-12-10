import type { LanguageModelUsage, ProviderMetadata } from "ai";
import AnalyticsService from "../infra/analytics.service";
import { CHAT_PROVIDER_NAME } from "./chat-cost-extractor";

export type ChatTurnOutcome = "ok" | "aborted" | "error";

const USAGE_FIELDS = [
  "inputTokens",
  "outputTokens",
  "totalTokens",
  "cachedInputTokens",
  "reasoningTokens",
] as const;

type UsageField = (typeof USAGE_FIELDS)[number];

/**
 * Accumulates the usage of every model step of one chat turn and reports it as a single
 * `chat_turn` analytics event, so aborted and failed turns still count the steps that finished.
 */
export class ChatTurnAnalytics {
  private readonly totals: Partial<Record<UsageField, number>> = {};
  private costUsd: number | undefined;
  private steps = 0;
  private reported = false;

  constructor(
    private readonly model: string,
    private readonly actorId: string,
    private readonly startedAt: number
  ) {}

  /**
   * Adds the usage of a finished model step.
   */
  public addStep(usage: LanguageModelUsage, providerMetadata?: ProviderMetadata) {
    this.steps++;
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
   * Emits the `chat_turn` event once; later calls and turns without any reported usage are skipped.
   */
  public report(outcome: ChatTurnOutcome) {
    if (this.reported || this.steps === 0) {
      return;
    }
    this.reported = true;
    AnalyticsService.track("chat_turn", {
      actorId: this.actorId,
      value: Math.round(performance.now() - this.startedAt),
      properties: {
        ...this.totals,
        ...(this.costUsd === undefined ? {} : { costUsd: this.costUsd }),
        model: this.model,
        outcome,
        steps: this.steps,
      },
    });
  }
}
