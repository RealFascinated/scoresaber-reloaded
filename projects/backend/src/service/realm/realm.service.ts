import { BadGatewayError } from "@ssr/common/error/bad-gateway-error";
import { NotFoundError } from "@ssr/common/error/not-found-error";
import { sortPpCurve } from "@ssr/common/leaderboard-curve/pp-curve";
import { ScoreSaberCurve } from "@ssr/common/leaderboard-curve/scoresaber-curve";
import Logger, { type ScopedLogger } from "@ssr/common/logger";
import { asc, sql } from "drizzle-orm";
import { db } from "../../db";
import { scoreSaberRealmsTable } from "../../db/schema";
import { ScoreSaberApiService } from "../external/scoresaber-api.service";
import CacheService, { CacheId } from "../infra/cache.service";

const REALMS_CACHE_KEY = "realms";

export class RealmService {
  private static readonly logger: ScopedLogger = Logger.withTopic("Realm");

  /**
   * Gets all of the realms, sorted by id. Reads the stored realms, and fetches them from ScoreSaber
   * first when none are stored yet, so the first caller after a fresh database still gets realms.
   *
   * @returns the realms
   */
  public static async getRealms() {
    return CacheService.fetch(CacheId.SCORESABER_REALMS, REALMS_CACHE_KEY, async () => {
      const storedRealms = await RealmService.loadStoredRealms();
      if (storedRealms.length > 0) {
        return storedRealms;
      }
      await RealmService.refreshRealms();
      return RealmService.loadStoredRealms();
    });
  }

  /**
   * Fetches the realms from ScoreSaber and stores them, updating realms that are already stored. Throws
   * when ScoreSaber cannot be reached so callers can keep serving the stored realms.
   */
  public static async refreshRealms() {
    const result = await ScoreSaberApiService.lookupRealms();
    if (!result.ok) {
      if (result.error === "not_found") {
        throw new NotFoundError("Realms not found on ScoreSaber");
      }
      throw new BadGatewayError(`Unable to fetch realms from ScoreSaber: ${result.message}`);
    }
    const realms = result.response;
    if (realms.length === 0) {
      throw new BadGatewayError("ScoreSaber returned no realms");
    }

    await db
      .insert(scoreSaberRealmsTable)
      .values(realms)
      .onConflictDoUpdate({
        target: scoreSaberRealmsTable.id,
        set: {
          name: sql`excluded."name"`,
          startDate: sql`excluded."startDate"`,
          endDate: sql`excluded."endDate"`,
          isAcceptingScores: sql`excluded."isAcceptingScores"`,
          hasPP: sql`excluded."hasPP"`,
          hasHistory: sql`excluded."hasHistory"`,
          decayFactor: sql`excluded."decayFactor"`,
        },
      });
    CacheService.invalidateMemoryKey(CacheId.SCORESABER_REALMS, REALMS_CACHE_KEY);
    RealmService.logger.info(`Stored ${realms.length} realms`);
  }

  /**
   * Gets the IDs of every realm.
   *
   * @returns the realm IDs in ascending order
   */
  public static async getRealmIds() {
    return (await RealmService.getRealms()).map(realm => realm.id);
  }

  /**
   * Gets the pp curve of a realm.
   *
   * @param realmId the ID of the realm
   * @returns the pp curve of the realm, sorted by ascending accuracy
   */
  public static async getRealmPpCurve(realmId: number) {
    return CacheService.fetch(CacheId.SCORESABER_REALM_PP_CURVE, `realm:${realmId}:pp-curve`, async () => {
      const result = await ScoreSaberApiService.lookupRealmPpCurve(realmId);
      if (!result.ok) {
        if (result.error === "not_found") {
          throw new NotFoundError(`Pp curve for realm "${realmId}" not found`);
        }
        throw new BadGatewayError(`Unable to fetch pp curve for realm "${realmId}": ${result.message}`);
      }
      return {
        curve: sortPpCurve(result.response.curve),
        positiveModifierCurve: sortPpCurve(result.response.positiveModifierCurve),
      };
    });
  }

  /**
   * Gets the pp curve points to use for pp calculations in a realm. Falls back to the
   * built-in default curve when the realm's curve cannot be fetched, so score ingestion
   * is not blocked by a ScoreSaber outage.
   *
   * @param realmId the ID of the realm
   * @returns the curve points, sorted by ascending accuracy
   */
  public static async getCalculationCurve(realmId: number) {
    try {
      return (await RealmService.getRealmPpCurve(realmId)).curve;
    } catch (error) {
      RealmService.logger.warn(`Falling back to the default pp curve for realm "${realmId}": ${error}`);
      return ScoreSaberCurve.DEFAULT_CURVE;
    }
  }

  private static async loadStoredRealms() {
    return db.select().from(scoreSaberRealmsTable).orderBy(asc(scoreSaberRealmsTable.id));
  }
}
