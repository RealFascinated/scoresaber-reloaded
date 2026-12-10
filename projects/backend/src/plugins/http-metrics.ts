import { Elysia, StatusMap } from "elysia";
import AnalyticsService from "../service/infra/analytics.service";

/**
 * Resolves the numeric HTTP status of a finished request.
 *
 * @param setStatus the status Elysia set on the response, numeric or a status name
 * @param responseValue the value returned by the handler
 */
export function resolveStatusCode(setStatus: number | string | undefined, responseValue: unknown) {
  if (typeof setStatus === "number") {
    return setStatus;
  }
  if (typeof setStatus === "string" && setStatus in StatusMap) {
    return StatusMap[setStatus as keyof typeof StatusMap];
  }
  if (responseValue instanceof Response) {
    return responseValue.status;
  }
  return 200;
}

/**
 * Buckets a status code into a low-cardinality class such as "2xx".
 *
 * @param statusCode the HTTP status code
 */
export function toStatusClass(statusCode: number) {
  return `${Math.floor(statusCode / 100)}xx`;
}

/**
 * Records request counts by route and status class, and request duration by route. Only requests that
 * matched a route template are measured; OPTIONS preflights, 404s and early hook rejections are skipped.
 */
export const httpMetrics = () => {
  const starts = new WeakMap<Request, number>();

  return new Elysia({ name: "http-metrics" })
    .onRequest(({ request }) => {
      starts.set(request, performance.now());
    })
    .onAfterResponse("global", ({ request, route, set, responseValue }) => {
      const start = starts.get(request);
      starts.delete(request);
      if (start === undefined || !route) {
        return;
      }

      const statusCode = resolveStatusCode(set.status, responseValue);
      const statusClass = toStatusClass(statusCode);

      AnalyticsService.counter("http_requests", { route, status_class: statusClass }).add(1);
      AnalyticsService.histogram("http_request_duration_ms", { route }).record(performance.now() - start);
    });
};
