import { describe, expect, it } from "bun:test";
import { resolveStatusCode, toRouteLabel, toStatusClass } from "./http-metrics";

describe("http-metrics", () => {
  it("buckets status codes into classes", () => {
    expect(toStatusClass(200)).toBe("2xx");
    expect(toStatusClass(304)).toBe("3xx");
    expect(toStatusClass(404)).toBe("4xx");
    expect(toStatusClass(503)).toBe("5xx");
  });

  it("uses the route template or unmatched", () => {
    expect(toRouteLabel("/player/:id")).toBe("/player/:id");
    expect(toRouteLabel("")).toBe("unmatched");
    expect(toRouteLabel(undefined)).toBe("unmatched");
  });

  it("resolves numeric, named, response and default statuses", () => {
    expect(resolveStatusCode(404, undefined)).toBe(404);
    expect(resolveStatusCode("Not Found", undefined)).toBe(404);
    expect(resolveStatusCode(undefined, new Response(null, { status: 201 }))).toBe(201);
    expect(resolveStatusCode(undefined, "ok")).toBe(200);
  });
});
