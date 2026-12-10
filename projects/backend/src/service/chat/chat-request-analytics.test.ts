import type { LanguageModelUsage } from "ai";
import { describe, expect, it } from "bun:test";
import { ChatUsageTotals } from "./chat-request-analytics";

function usage(input: number, output: number, cached?: number, reasoning?: number) {
  return {
    inputTokens: input,
    outputTokens: output,
    totalTokens: input + output,
    inputTokenDetails: { noCacheTokens: undefined, cacheReadTokens: cached, cacheWriteTokens: undefined },
    outputTokenDetails: { textTokens: undefined, reasoningTokens: reasoning },
  } satisfies LanguageModelUsage;
}

describe("ChatUsageTotals", () => {
  it("sums tokens, cost and calls", () => {
    const totals = new ChatUsageTotals();
    totals.add(usage(10, 5, 2, 1), { chat: { cost: 0.5 } });
    totals.add(usage(20, 5), { chat: { cost: 0.25 } });
    expect(totals.steps).toBe(2);
    expect(totals.toProperties()).toEqual({
      inputTokens: 30,
      outputTokens: 10,
      totalTokens: 40,
      cachedInputTokens: 2,
      reasoningTokens: 1,
      costUsd: 0.75,
    });
  });

  it("omits what no call reported", () => {
    const totals = new ChatUsageTotals();
    totals.add(usage(1, 1));
    expect(totals.toProperties()).toEqual({ inputTokens: 1, outputTokens: 1, totalTokens: 2 });
  });
});
