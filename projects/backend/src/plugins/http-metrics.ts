import { Elysia, StatusMap } from "elysia";
import AnalyticsService from "../service/infra/analytics.service";

const UNMATCHED_ROUTE = "unmatched";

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
 * Returns the matched route template (e.g. /player/:id) as a metric label, or "unmatched".
 *
 * @param route the route template Elysia matched, empty when none matched
 */
export function toRouteLabel(route: string | undefined) {
  return route ? route : UNMATCHED_ROUTE;
}

/** Records request counts by route and status class, and request duration by route. */
export const httpMetrics = () => {
  const starts = new WeakMap<Request, number>();

  return new Elysia({ name: "http-metrics" })
    .onRequest(({ request }) => {
      starts.set(request, performance.now());
    })
    .onAfterResponse("global", ({ request, route, set, responseValue }) => {
      const start = starts.get(request);
      if (start === undefined) {
        return;
      }
      starts.delete(request);

      const routeLabel = toRouteLabel(route);
      const statusClass = toStatusClass(resolveStatusCode(set.status, responseValue));

      AnalyticsService.counter("http_requests", { route: routeLabel, status_class: statusClass }).add(1);
      AnalyticsService.histogram("http_request_duration_ms", { route: routeLabel }).record(
        performance.now() - start
      );
    });
};
