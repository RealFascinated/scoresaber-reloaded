import { env } from "@ssr/common/env";
import Logger, { type ScopedLogger } from "@ssr/common/logger";
import { Actor, type Counter, type Gauge, type Histogram, PrismClient } from "prism-analytics-client";

type AnalyticsProperties = Record<string, string | number | boolean>;

export type AnalyticsPoint = {
  value?: number;
  properties?: AnalyticsProperties;
  actor?: Actor;
};

export type CounterHandle = Pick<Counter, "add">;
export type GaugeHandle = Pick<Gauge, "set">;
export type HistogramHandle = Pick<Histogram, "record" | "startTimer" | "time">;

const NOOP_COUNTER: CounterHandle = { add: () => {} };
const NOOP_GAUGE: GaugeHandle = { set: () => {} };
const NOOP_HISTOGRAM: HistogramHandle = {
  record: () => {},
  startTimer: () => () => 0,
  time: work => work(),
};

export default class AnalyticsService {
  private static readonly logger: ScopedLogger = Logger.withTopic("Analytics");
  private static readonly client: PrismClient | undefined =
    process.env.NODE_ENV === "test"
      ? undefined
      : new PrismClient(env.PRISM_API, env.PRISM_TOKEN, {
          onError: error => {
            AnalyticsService.logger.warn(`Analytics error: ${error.message}`);
          },
        });

  /**
   * Queues an analytics event. Never throws or blocks; the client batches and sends in the background.
   * A malformed point (invalid name, value, actor or properties) makes the client throw, so it is
   * logged and dropped here to keep analytics from failing the caller. Disabled under test so no
   * network is attempted.
   *
   * @param name the event name
   * @param point the optional value, properties and actor of the event
   */
  public static track(name: string, point: AnalyticsPoint = {}) {
    if (AnalyticsService.client === undefined) {
      return;
    }
    try {
      AnalyticsService.client.queuePoint({ name, ...point });
    } catch (error) {
      AnalyticsService.logger.warn(
        `Dropped analytics event "${name}": ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Returns the counter of this name and labels. A no-op handle when analytics is disabled.
   *
   * @param name the metric name
   * @param labels the metric labels
   */
  public static counter(name: string, labels?: Record<string, string>) {
    const handle: CounterHandle = AnalyticsService.client?.counter(name, labels) ?? NOOP_COUNTER;
    return handle;
  }

  /**
   * Returns the gauge of this name and labels. A no-op handle when analytics is disabled.
   *
   * @param name the metric name
   * @param labels the metric labels
   */
  public static gauge(name: string, labels?: Record<string, string>) {
    const handle: GaugeHandle = AnalyticsService.client?.gauge(name, labels) ?? NOOP_GAUGE;
    return handle;
  }

  /**
   * Returns the histogram of this name and labels. A no-op handle when analytics is disabled.
   *
   * @param name the metric name
   * @param labels the metric labels
   */
  public static histogram(name: string, labels?: Record<string, string>) {
    const handle: HistogramHandle = AnalyticsService.client?.histogram(name, labels) ?? NOOP_HISTOGRAM;
    return handle;
  }

  /**
   * Flushes queued events and metrics, then stops the client. Called on graceful shutdown.
   */
  public static async close() {
    await AnalyticsService.client?.close();
  }
}
