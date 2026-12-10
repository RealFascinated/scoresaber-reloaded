import { describe, expect, it } from "bun:test";
import {
  beatLeaderEndpointLabel,
  externalApiOutcomeForStatus,
  scoreSaberEndpointLabel,
} from "./external-api-metrics";

describe("scoreSaberEndpointLabel", () => {
  it("templates ids", () => {
    expect(scoreSaberEndpointLabel("https://scoresaber.com/api/v2/players/76561198000000000")).toBe(
      "v2/players/:id"
    );
    expect(scoreSaberEndpointLabel("https://scoresaber.com/api/player/1/scores?page=2")).toBe(
      "player/:id/scores"
    );
  });

  it("falls back to other", () => {
    expect(scoreSaberEndpointLabel("https://scoresaber.com/api/unknown/1")).toBe("other");
  });
});

describe("beatLeaderEndpointLabel", () => {
  it("templates ids and ignores the query string", () => {
    expect(beatLeaderEndpointLabel("https://api.beatleader.com/players?page=1&count=50")).toBe("players");
    expect(beatLeaderEndpointLabel("https://api.beatleader.com/player/123")).toBe("player/:id");
    expect(beatLeaderEndpointLabel("https://api.beatleader.com/player/123/scores")).toBe("player/:id/scores");
    expect(beatLeaderEndpointLabel("https://api.beatleader.com/leaderboards/hash/ABC")).toBe(
      "leaderboards/hash/:hash"
    );
    expect(beatLeaderEndpointLabel("https://cdn.scorestats.beatleader.com/99.json")).toBe("score-stats/:id");
  });

  it("falls back to other", () => {
    expect(beatLeaderEndpointLabel("https://api.beatleader.com/nope/1/2")).toBe("other");
  });
});

describe("externalApiOutcomeForStatus", () => {
  it("maps status classes", () => {
    expect(externalApiOutcomeForStatus(200)).toBe("ok");
    expect(externalApiOutcomeForStatus(404)).toBe("http_4xx");
    expect(externalApiOutcomeForStatus(429)).toBe("http_429");
    expect(externalApiOutcomeForStatus(503)).toBe("http_5xx");
  });
});
