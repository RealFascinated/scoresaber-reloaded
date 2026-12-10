import os from "node:os";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { redisClient } from "../../common/redis";
import { QueueManager } from "../../queue/queue-manager";
import AnalyticsService from "./analytics.service";

const SAMPLE_INTERVAL_MS = 10_000;
const CPU_CORES = Math.max(1, os.availableParallelism());

/** Samples process, Redis and queue health every 10 seconds and reports them as gauges. */
export default class RuntimeMetricsService {
  private static timer: ReturnType<typeof setInterval> | undefined;
  private static eventLoopDelay = monitorEventLoopDelay({ resolution: 100 });
  private static lastCpuUsage = process.cpuUsage();
  private static lastSampledAt = Date.now();

  /** Starts sampling; does nothing when already started. */
  public static start() {
    if (RuntimeMetricsService.timer) {
      return;
    }
    RuntimeMetricsService.lastCpuUsage = process.cpuUsage();
    RuntimeMetricsService.lastSampledAt = Date.now();
    RuntimeMetricsService.eventLoopDelay.enable();
    RuntimeMetricsService.timer = setInterval(() => {
      void RuntimeMetricsService.sample();
    }, SAMPLE_INTERVAL_MS);
    RuntimeMetricsService.timer.unref();
  }

  /** Stops sampling. */
  public static stop() {
    if (RuntimeMetricsService.timer) {
      clearInterval(RuntimeMetricsService.timer);
      RuntimeMetricsService.timer = undefined;
    }
    RuntimeMetricsService.eventLoopDelay.disable();
  }

  private static async sample() {
    const memory = process.memoryUsage();
    AnalyticsService.gauge("memory_heap_used_bytes").set(memory.heapUsed);
    AnalyticsService.gauge("memory_heap_total_bytes").set(memory.heapTotal);
    AnalyticsService.gauge("memory_rss_bytes").set(memory.rss);
    AnalyticsService.gauge("process_uptime_seconds").set(process.uptime());

    const now = Date.now();
    const elapsedMs = now - RuntimeMetricsService.lastSampledAt;
    if (elapsedMs > 0) {
      const delta = process.cpuUsage(RuntimeMetricsService.lastCpuUsage);
      const usedCpuMs = (delta.user + delta.system) / 1000;
      AnalyticsService.gauge("process_cpu_percent").set((usedCpuMs / elapsedMs / CPU_CORES) * 100);
    }
    RuntimeMetricsService.lastCpuUsage = process.cpuUsage();
    RuntimeMetricsService.lastSampledAt = now;

    const maxLagMs = Math.max(0, RuntimeMetricsService.eventLoopDelay.max / 1e6 - 100);
    AnalyticsService.gauge("event_loop_lag_ms").set(maxLagMs);
    RuntimeMetricsService.eventLoopDelay.reset();

    await Promise.all([RuntimeMetricsService.sampleRedis(), RuntimeMetricsService.sampleQueues()]);
  }

  private static async sampleQueues() {
    await Promise.all(
      QueueManager.getQueues().map(async queue => {
        try {
          AnalyticsService.gauge("queue_size", { queue: queue.id }).set(await queue.getSize());
        } catch {
          return;
        }
      })
    );
  }

  private static async sampleRedis() {
    const startedAt = performance.now();
    try {
      const response = await redisClient.ping();
      AnalyticsService.gauge("redis_up").set(response === "PONG" ? 1 : 0);
      AnalyticsService.gauge("redis_ping_ms").set(Math.max(0, performance.now() - startedAt));
    } catch {
      AnalyticsService.gauge("redis_up").set(0);
    }
  }
}
