import { DEFAULT_REALM_ID } from "@ssr/common/realm";
import { beforeEach, describe, expect, test } from "bun:test";
import { HttpResponse } from "msw";
import { db } from "../../db";
import { scoreSaberRealmsTable } from "../../db/schema";
import { server } from "../../../test/helpers/msw-server";
import { SEEDED_REALMS } from "../../../test/helpers/seed";
import { scoreSaberApi, scoreSaberApiFailure } from "../../../test/helpers/scoresaber-api.test-utils";
import { RealmService } from "./realm.service";

const BASE_START_DATE = "2024-01-01T00:00:00.000Z";
const SEEDED_REALM_IDS = SEEDED_REALMS.map(realm => realm.id);
const NEW_REALM = { id: Math.max(...SEEDED_REALM_IDS) + 1, name: "Future Realm" };

function buildRealm(id: number, name: string) {
  return {
    id,
    name,
    startDate: BASE_START_DATE,
    endDate: null,
    isAcceptingScores: true,
    hasPP: true,
    hasHistory: true,
    decayFactor: 0.965,
  };
}

function serveRealms(realms: ReturnType<typeof buildRealm>[]) {
  server.use(scoreSaberApi("/v2/realms", () => HttpResponse.json(realms)));
}

beforeEach(async () => {
  await db.delete(scoreSaberRealmsTable);
  serveRealms([buildRealm(DEFAULT_REALM_ID, "Steam")]);
  await RealmService.refreshRealms();
});

function buildSeededRealms() {
  return SEEDED_REALMS.map(realm => buildRealm(realm.id, realm.name));
}

describe("RealmService", () => {
  describe("refreshRealms", () => {
    test("stores a realm ScoreSaber newly added", async () => {
      serveRealms([...buildSeededRealms(), buildRealm(NEW_REALM.id, NEW_REALM.name)]);

      await RealmService.refreshRealms();

      const realms = await RealmService.getRealms();
      expect(realms.map(realm => realm.id)).toEqual([...SEEDED_REALM_IDS, NEW_REALM.id]);
      expect(realms[realms.length - 1]?.name).toBe(NEW_REALM.name);
    });

    test("throws when ScoreSaber cannot be reached", async () => {
      server.use(scoreSaberApiFailure("/v2/realms", 403));

      await expect(RealmService.refreshRealms()).rejects.toThrow("Unable to fetch realms from ScoreSaber");
    });
  });

  describe("getRealms", () => {
    test("serves stored realms when ScoreSaber fails", async () => {
      serveRealms(buildSeededRealms());
      await RealmService.refreshRealms();
      server.use(scoreSaberApiFailure("/v2/realms", 403));

      const realms = await RealmService.getRealms();

      expect(realms.map(realm => realm.id)).toEqual(SEEDED_REALM_IDS);
    });

    test("fetches the realms from ScoreSaber when none are stored", async () => {
      await db.delete(scoreSaberRealmsTable);
      serveRealms([...buildSeededRealms()].reverse());

      const realms = await RealmService.getRealms();

      expect(realms.map(realm => realm.id)).toEqual(SEEDED_REALM_IDS);
    });
  });

  describe("getRealmIds", () => {
    test("includes every realm ScoreSaber has added", async () => {
      serveRealms([...buildSeededRealms(), buildRealm(NEW_REALM.id, NEW_REALM.name)]);
      await RealmService.refreshRealms();

      expect(await RealmService.getRealmIds()).toEqual([...SEEDED_REALM_IDS, NEW_REALM.id]);
    });
  });
});
