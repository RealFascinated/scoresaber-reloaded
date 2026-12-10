import { env } from "@ssr/common/env";
import Logger, { type ScopedLogger } from "@ssr/common/logger";
import { PrismClient } from "prism-analytics-client";

type AnalyticsProperties = Record<string, string | number | boolean>;

export type AnalyticsPoint = {
  value?: number;
  properties?: AnalyticsProperties;
  actorId?: string;
};

export default class AnalyticsService {
  private static readonly logger: ScopedLogger = Logger.withTopic("Analytics");
  private static readonly client: PrismClient | undefined =
    process.env.NODE_ENV === "test"
      ? undefined
      : new PrismClient(env.PRISM_API, env.PRISM_TOKEN, {
          lenient: true,
          onError: error => {
            AnalyticsService.logger.warn(`Analytics error: ${error.message}`);
          },
        });

  /**
   * Queues an analytics event. Never throws or blocks; the client batches and sends in the background.
   * Disabled under test so no network is attempted.
   *
   * @param name the event name
   * @param point the optional value, properties and actor of the event
   */
  public static track(name: string, point: AnalyticsPoint = {}) {
    AnalyticsService.client?.queuePoint({ name, ...point });
  }

  /**
   * Flushes queued events and stops the client. Called on graceful shutdown.
   */
  public static async close() {
    await AnalyticsService.client?.close();
  }
}
