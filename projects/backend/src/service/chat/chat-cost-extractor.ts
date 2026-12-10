import type { MetadataExtractor } from "@ai-sdk/openai-compatible";

export const CHAT_PROVIDER_NAME = "chat";

type UsageBody = { usage?: { cost?: number } | null };

function readCost(body: unknown) {
  const cost = (body as UsageBody | null)?.usage?.cost;
  return typeof cost === "number" && Number.isFinite(cost) ? cost : undefined;
}

function toMetadata(cost: number | undefined) {
  return cost === undefined ? undefined : { [CHAT_PROVIDER_NAME]: { cost } };
}

/**
 * Surfaces the USD `usage.cost` that the chat API returns, which the SDK otherwise drops, as
 * `providerMetadata.chat.cost` for both streaming and non-streaming responses.
 */
export const chatCostExtractor = {
  extractMetadata: async ({ parsedBody }) => toMetadata(readCost(parsedBody)),
  createStreamExtractor: () => {
    let cost: number | undefined;
    return {
      processChunk: parsedChunk => {
        cost = readCost(parsedChunk) ?? cost;
      },
      buildMetadata: () => toMetadata(cost),
    };
  },
} satisfies MetadataExtractor;
