import Logger from "@ssr/common/logger";
import { Elysia } from "elysia";

const log = Logger.withTopic("HTTP");

/** Logs each request's method, path, status and duration at debug level. */
export const requestLog = () => {
  const starts = new WeakMap<Request, number>();

  return new Elysia({ name: "request-log" })
    .onRequest(({ request }) => {
      starts.set(request, performance.now());
    })
    .onAfterResponse("global", ({ request, route, set, responseValue }) => {
      const start = starts.get(request);
      if (start === undefined) {
        return;
      }
      starts.delete(request);

      const status =
        typeof set.status === "number"
          ? set.status
          : responseValue instanceof Response
            ? responseValue.status
            : 200;
      const durationMs = Math.round(performance.now() - start);
      const path = new URL(request.url).pathname;

      log.debug(`${request.method} ${path} ${status}`, { status, durationMs, route });
    });
};
