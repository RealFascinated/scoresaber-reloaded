import Logger from "@ssr/common/logger";
import { getMidnightAlignedDate } from "@ssr/common/utils/time-utils";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { ScoreSaberAccountsRepository } from "../../repositories/scoresaber-accounts.repository";
import { TableCountsRepository } from "../../repositories/table-counts.repository";
import { BeatLeaderApiService } from "../external/beatleader-api.service";
import { ScoreSaberApiService } from "../external/scoresaber-api.service";
import { PlayerHmdService } from "../player/player-hmd.service";
import AnalyticsService from "./analytics.service";

const FAST_INTERVAL_MS = 60_000;
const SLOW_INTERVAL_MS = 300_000;

const log = Logger.withTopic("Snapshot Metrics");

export type TableSizeRow = {
  tableName: string;
  totalSizeBytes: number | string;
  dataSizeBytes: number | string;
  indexSizeBytes: number | string;
};

export type TableSizeSample = {
  table: string;
  type: "total" | "data" | "index";
  bytes: number;
};

/**
 * Flattens per-table size rows into one sample per table and size type, plus the database total.
 *
 * @param rows the rows returned by the table size query
 */
export function mapTableSizeRows(rows: TableSizeRow[]) {
  let totalBytes = 0;
  const samples: TableSizeSample[] = [];
  for (const row of rows) {
    const total = Number(row.totalSizeBytes);
    totalBytes += total;
    samples.push(
      { table: row.tableName, type: "total", bytes: total },
      { table: row.tableName, type: "data", bytes: Number(row.dataSizeBytes) },
      { table: row.tableName, type: "index", bytes: Number(row.indexSizeBytes) }
    );
  }
  return { totalBytes, samples };
}

/** Samples database and account snapshot counts and reports them as gauges. */
export default class SnapshotMetricsService {
  private static fastTimer: ReturnType<typeof setInterval> | undefined;
  private static slowTimer: ReturnType<typeof setInterval> | undefined;

  /** Starts sampling; does nothing when already started. */
  public static start() {
    if (SnapshotMetricsService.fastTimer) {
      return;
    }
    SnapshotMetricsService.fastTimer = setInterval(() => {
      void SnapshotMetricsService.sampleFast();
    }, FAST_INTERVAL_MS);
    SnapshotMetricsService.slowTimer = setInterval(() => {
      void SnapshotMetricsService.sampleSlow();
    }, SLOW_INTERVAL_MS);
    SnapshotMetricsService.fastTimer.unref();
    SnapshotMetricsService.slowTimer.unref();
  }

  /** Stops sampling. */
  public static stop() {
    clearInterval(SnapshotMetricsService.fastTimer);
    clearInterval(SnapshotMetricsService.slowTimer);
    SnapshotMetricsService.fastTimer = undefined;
    SnapshotMetricsService.slowTimer = undefined;
  }

  private static async sampleFast() {
    await Promise.all([
      SnapshotMetricsService.guard("table counts", async () => {
        const counts = await TableCountsRepository.getCounts();
        AnalyticsService.gauge("tracked_players_total").set(counts.scoresaberAccounts);
        AnalyticsService.gauge("tracked_players_inactive").set(counts.scoresaberInactiveAccounts);
        AnalyticsService.gauge("total_tracked_scores").set(counts.scoresaberScores);
        AnalyticsService.gauge("total_tracked_previous_scores").set(counts.scoresaberScoreHistory);
        AnalyticsService.gauge("leaderboard_count").set(counts.scoresaberLeaderboards);
      }),
      SnapshotMetricsService.guard("daily new accounts", async () => {
        const joined = await ScoreSaberAccountsRepository.countJoinedSince(
          getMidnightAlignedDate(new Date())
        );
        AnalyticsService.gauge("daily_new_accounts").set(joined);
      }),
    ]);
  }

  private static async sampleSlow() {
    await Promise.all([
      SnapshotMetricsService.guard("postgres size", SnapshotMetricsService.sampleDatabaseSize),
      SnapshotMetricsService.guard("active hmd usage", async () => {
        const usage = await PlayerHmdService.getActiveHmdUsage();
        for (const [hmd, count] of Object.entries(usage)) {
          AnalyticsService.gauge("active_players_hmd", { hmd }).set(count);
        }
      }),
      SnapshotMetricsService.guard("active accounts", async () => {
        const activeAccounts = await ScoreSaberApiService.getActivePlayerCount();
        if (activeAccounts === undefined) {
          log.warn("Failed to look up active player count, skipping active_accounts sample");
          return;
        }
        AnalyticsService.gauge("active_accounts").set(activeAccounts);
      }),
      SnapshotMetricsService.guard("beatleader players", async () => {
        const result = await BeatLeaderApiService.lookupPlayersTotal();
        if (!result.ok) {
          log.warn(`Failed to look up BeatLeader players total: ${result.message}`);
          return;
        }
        if (Number.isFinite(result.response)) {
          AnalyticsService.gauge("beatleader_players").set(result.response);
        }
      }),
    ]);
  }

  private static async sampleDatabaseSize() {
    const result = await db.execute<TableSizeRow>(sql`
      SELECT
        tablename AS "tableName",
        pg_total_relation_size(quote_ident(tablename)) AS "totalSizeBytes",
        pg_relation_size(quote_ident(tablename)) AS "dataSizeBytes",
        pg_indexes_size(quote_ident(tablename)) AS "indexSizeBytes"
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY pg_total_relation_size(quote_ident(tablename)) DESC
    `);
    const { totalBytes, samples } = mapTableSizeRows(result.rows);
    AnalyticsService.gauge("postgres_db_size_bytes").set(totalBytes);
    for (const sample of samples) {
      AnalyticsService.gauge("postgres_table_size_bytes", { table: sample.table, type: sample.type }).set(
        sample.bytes
      );
    }
  }

  private static async guard(name: string, sampler: () => Promise<void>) {
    try {
      await sampler();
    } catch (error) {
      log.warn(`Failed to sample ${name}:`, error);
    }
  }
}
