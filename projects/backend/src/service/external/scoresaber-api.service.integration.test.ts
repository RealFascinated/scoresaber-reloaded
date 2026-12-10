import { describe, expect, test } from "bun:test";
import { HttpResponse, delay } from "msw";
import { server } from "../../../test/helpers/msw-server";
import { scoreSaberApi } from "../../../test/helpers/scoresaber-api.test-utils";
import { buildScoreSaberV2PlayerToken } from "../../../test/helpers/scoresaber.fixture";
import { ScoreSaberApiService } from "./scoresaber-api.service";

describe("ScoreSaberApiService requests", () => {
  test("a slow first response is hedged and the call resolves with the fast duplicate", async () => {
    const playerId = "76561198000000101";
    let requests = 0;
    server.use(
      scoreSaberApi("/v2/players/:id", async () => {
        requests++;
        if (requests === 1) {
          await delay(3000);
        }
        return HttpResponse.json(buildScoreSaberV2PlayerToken({ id: playerId }));
      })
    );

    const startedAt = performance.now();
    const player = await ScoreSaberApiService.lookupPlayer(playerId, undefined, { fresh: true });
    const elapsedMs = performance.now() - startedAt;

    expect(player.ok ? player.response.id : undefined).toBe(playerId);
    expect(requests).toBe(2);
    expect(elapsedMs).toBeGreaterThanOrEqual(700);
    expect(elapsedMs).toBeLessThan(2000);
  });

  test("a fast response is not hedged", async () => {
    const playerId = "76561198000000102";
    let requests = 0;
    server.use(
      scoreSaberApi("/v2/players/:id", () => {
        requests++;
        return HttpResponse.json(buildScoreSaberV2PlayerToken({ id: playerId }));
      })
    );

    const startedAt = performance.now();
    const player = await ScoreSaberApiService.lookupPlayer(playerId, undefined, { fresh: true });

    expect(player.ok ? player.response.id : undefined).toBe(playerId);
    expect(requests).toBe(1);
    expect(performance.now() - startedAt).toBeLessThan(700);
  });

  test("a 404 is neither retried nor hedged", async () => {
    const playerId = "76561198000000103";
    let requests = 0;
    server.use(
      scoreSaberApi("/v2/players/:id", () => {
        requests++;
        return new HttpResponse(null, { status: 404 });
      })
    );

    const startedAt = performance.now();
    const player = await ScoreSaberApiService.lookupPlayer(playerId, undefined, { fresh: true });

    expect(player).toMatchObject({ ok: false, error: "not_found", status: 404 });
    expect(requests).toBe(1);
    expect(performance.now() - startedAt).toBeLessThan(2000);
  });

  test("a not found player resolves to a not_found failure", async () => {
    const playerId = "76561198000000108";
    server.use(scoreSaberApi("/v2/players/:id", () => new HttpResponse(null, { status: 404 })));

    const result = await ScoreSaberApiService.lookupPlayer(playerId, undefined, { fresh: true });

    expect(result).toMatchObject({ ok: false, error: "not_found", status: 404 });
  });

  test("retrying stops when the next backoff would exceed the total deadline", async () => {
    const playerId = "76561198000000104";
    let requests = 0;
    server.use(
      scoreSaberApi("/v2/players/:id", () => {
        requests++;
        return new HttpResponse(null, { status: 429, headers: { "retry-after": "20" } });
      })
    );

    const startedAt = performance.now();
    const player = await ScoreSaberApiService.lookupPlayer(playerId, undefined, { fresh: true });

    expect(player).toMatchObject({ ok: false, error: "rate_limited", status: 429 });
    expect(requests).toBe(1);
    expect(performance.now() - startedAt).toBeLessThan(2000);
  });

  test("a server error is retried until it recovers", async () => {
    const playerId = "76561198000000105";
    let requests = 0;
    server.use(
      scoreSaberApi("/v2/players/:id", () => {
        requests++;
        if (requests === 1) {
          return new HttpResponse(null, { status: 503 });
        }
        return HttpResponse.json(buildScoreSaberV2PlayerToken({ id: playerId }));
      })
    );

    const player = await ScoreSaberApiService.lookupPlayer(playerId, undefined, { fresh: true });

    expect(player.ok ? player.response.id : undefined).toBe(playerId);
    expect(requests).toBe(2);
  });
});
