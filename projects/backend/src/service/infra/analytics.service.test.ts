import { describe, expect, it } from "bun:test";
import AnalyticsService from "./analytics.service";

describe("AnalyticsService without a client", () => {
  it("returns usable no-op metric handles", async () => {
    AnalyticsService.counter("test_counter", { kind: "a" }).add(2);
    AnalyticsService.gauge("test_gauge").set(5);
    const histogram = AnalyticsService.histogram("test_histogram");
    histogram.record(10);
    expect(histogram.startTimer()()).toBe(0);
    expect(histogram.time(() => 42)).toBe(42);
    AnalyticsService.track("test_event");
    await AnalyticsService.close();
  });
});
