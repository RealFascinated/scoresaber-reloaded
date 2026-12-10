import AnalyticsService from "../infra/analytics.service";

export type ExternalApiService = "scoresaber" | "beatleader";
export type ExternalApiOutcome = "ok" | "http_4xx" | "http_429" | "http_5xx" | "timeout" | "network";

type EndpointLabel = [RegExp, string];

const SCORESABER_ENDPOINT_LABELS: EndpointLabel[] = [
  [/^v2\/players\/count$/, "v2/players/count"],
  [/^v2\/players$/, "v2/players"],
  [/^v2\/players\/[^/]+$/, "v2/players/:id"],
  [/^player\/[^/]+\/scores$/, "player/:id/scores"],
  [/^user\/[^/]+\/refresh$/, "user/:id/refresh"],
  [/^leaderboard\/by-id\/[^/]+\/info$/, "leaderboard/by-id/:id/info"],
  [/^leaderboard\/by-id\/[^/]+\/scores$/, "leaderboard/by-id/:id/scores"],
  [/^leaderboard\/by-hash\/[^/]+\/info$/, "leaderboard/by-hash/:hash/info"],
  [/^ranking\/requests\/[^/]+$/, "ranking/requests/:query"],
  [/^v2\/leaderboards$/, "v2/leaderboards"],
  [/^v2\/leaderboards\/[^/]+\/scores$/, "v2/leaderboards/:id/scores"],
  [/^v2\/scores\/[^/]+$/, "v2/scores/:id"],
  [/^v2\/realms$/, "v2/realms"],
  [/^v2\/realms\/[^/]+\/pp-curve$/, "v2/realms/:id/pp-curve"],
];

const BEATLEADER_ENDPOINT_LABELS: EndpointLabel[] = [
  [/^players$/, "players"],
  [/^player\/[^/]+$/, "player/:id"],
  [/^player\/[^/]+\/scores$/, "player/:id/scores"],
  [/^leaderboards\/hash\/[^/]+$/, "leaderboards/hash/:hash"],
  [/^[^/]+\.json$/, "score-stats/:id"],
];

function endpointLabel(url: string, labels: EndpointLabel[], pathPrefix: RegExp) {
  const path = new URL(url).pathname.replace(pathPrefix, "");
  return labels.find(([pattern]) => pattern.test(path))?.[1] ?? "other";
}

/**
 * Maps a ScoreSaber API URL to a bounded endpoint template so metric labels stay low-cardinality.
 *
 * @param url the full request URL
 * @returns the endpoint template, or "other" when no template matches
 */
export function scoreSaberEndpointLabel(url: string) {
  return endpointLabel(url, SCORESABER_ENDPOINT_LABELS, /^\/api\//);
}

/**
 * Maps a BeatLeader API URL to a bounded endpoint template so metric labels stay low-cardinality.
 *
 * @param url the full request URL
 * @returns the endpoint template, or "other" when no template matches
 */
export function beatLeaderEndpointLabel(url: string) {
  return endpointLabel(url, BEATLEADER_ENDPOINT_LABELS, /^\//);
}

/**
 * Maps an HTTP status code to the request outcome label.
 *
 * @param status the HTTP status code
 */
export function externalApiOutcomeForStatus(status: number) {
  const outcome: ExternalApiOutcome =
    status === 429 ? "http_429" : status >= 500 ? "http_5xx" : status >= 400 ? "http_4xx" : "ok";
  return outcome;
}

/**
 * Records the duration of one outbound request attempt.
 *
 * @param service the upstream service
 * @param endpoint the bounded endpoint template
 * @param outcome how the attempt ended
 * @param durationMs the attempt duration in milliseconds
 */
export function recordExternalApiRequest(
  service: ExternalApiService,
  endpoint: string,
  outcome: ExternalApiOutcome,
  durationMs: number
) {
  AnalyticsService.histogram("external_api_request_duration_ms", { service, endpoint, outcome }).record(
    durationMs
  );
}
