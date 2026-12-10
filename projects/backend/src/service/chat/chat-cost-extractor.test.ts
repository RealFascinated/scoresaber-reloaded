import { describe, expect, it } from "bun:test";
import { chatCostExtractor } from "./chat-cost-extractor";

describe("chatCostExtractor", () => {
  it("reads usage.cost from a non-stream body", async () => {
    const body = {
      id: "gen-1",
      choices: [{ message: { role: "assistant", content: "hi" }, finish_reason: "stop" }],
      usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0.00123 },
    };

    expect(await chatCostExtractor.extractMetadata({ parsedBody: body })).toEqual({
      chat: { cost: 0.00123 },
    });
  });

  it("returns nothing when the body has no cost", async () => {
    const body = { usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } };

    expect(await chatCostExtractor.extractMetadata({ parsedBody: body })).toBeUndefined();
    expect(await chatCostExtractor.extractMetadata({ parsedBody: null })).toBeUndefined();
  });

  it("takes the cost from the final usage chunk of a stream", () => {
    const extractor = chatCostExtractor.createStreamExtractor();
    const chunks = [
      { choices: [{ delta: { role: "assistant", content: "" } }], usage: null },
      { choices: [{ delta: { content: "hi" } }], usage: null },
      { choices: [{ delta: {}, finish_reason: "stop" }] },
      { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0.0042 } },
    ];
    for (const chunk of chunks) {
      extractor.processChunk(chunk);
    }

    expect(extractor.buildMetadata()).toEqual({ chat: { cost: 0.0042 } });
  });

  it("returns nothing for a stream without cost", () => {
    const extractor = chatCostExtractor.createStreamExtractor();
    extractor.processChunk({ choices: [{ delta: { content: "hi" } }] });

    expect(extractor.buildMetadata()).toBeUndefined();
  });
});
