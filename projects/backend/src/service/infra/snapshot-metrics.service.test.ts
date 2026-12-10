import { describe, expect, it } from "bun:test";
import { mapTableSizeRows } from "./snapshot-metrics.service";

describe("mapTableSizeRows", () => {
  it("emits total, data and index samples per table and sums the totals", () => {
    const result = mapTableSizeRows([
      { tableName: "a", totalSizeBytes: "300", dataSizeBytes: 200, indexSizeBytes: "100" },
      { tableName: "b", totalSizeBytes: 50, dataSizeBytes: "30", indexSizeBytes: 20 },
    ]);

    expect(result.totalBytes).toBe(350);
    expect(result.samples).toHaveLength(6);
    expect(result.samples[0]).toEqual({ table: "a", type: "total", bytes: 300 });
    expect(result.samples[2]).toEqual({ table: "a", type: "index", bytes: 100 });
    expect(result.samples[4]).toEqual({ table: "b", type: "data", bytes: 30 });
  });

  it("returns an empty result for no rows", () => {
    expect(mapTableSizeRows([])).toEqual({ totalBytes: 0, samples: [] });
  });
});
