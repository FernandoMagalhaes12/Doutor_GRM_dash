import { test, expect } from "bun:test";
import { SnapshotMemoryCache } from "./grm-cache";
import { GRM_CLOCK_VERSION } from "./grm-clock";
import { normalize } from "./calculations";
import { selectQueryWindow } from "./query-window";

function row(key = "period", validatedAt = Date.parse("2026-11-09T18:00:00Z"), id = "A") {
  const begin = Date.parse("2026-10-01T03:00:00Z"),
    end = begin + 86400000;
  return {
    key,
    validatedAt,
    payload: JSON.stringify({
      ...selectQueryWindow(
        normalize([
          {
            id,
            equipmentTag: "QA",
            reasonName: "OPERANDO",
            statusType: "Operating",
            startDate: begin + 3600000,
            endDate: begin + 7200000,
          },
        ]),
        begin,
        end,
        validatedAt,
      ),
      queryBegin: new Date(begin).toISOString(),
      queryEnd: new Date(end).toISOString(),
      clockVersion: GRM_CLOCK_VERSION,
    }),
  };
}
test("cache reutiliza conteúdo exato; invalida revisão e correção no mesmo milissegundo", () => {
  const cache = new SnapshotMemoryCache(),
    firstRow = row();
  const first = cache.decode(firstRow);
  expect(cache.decode({ ...firstRow })).toBe(first);
  expect(cache.decode({ ...firstRow, validatedAt: firstRow.validatedAt + 1 })).not.toBe(first);
  const corrected = cache.decode(row("period", firstRow.validatedAt + 1, "B"));
  expect(corrected.logs[0].id).toBe("B");
  expect(corrected.logs[0].start).toBe(first.logs[0].start);
  expect(first.logs[0].id).toBe("A");
});
test("LRU limitado; snapshots grandes não ficam retidos; falha não reutiliza cache anterior", () => {
  const cache = new SnapshotMemoryCache(100000, 2),
    a = row("a"),
    b = row("b"),
    c = row("c");
  const firstA = cache.decode(a),
    firstB = cache.decode(b);
  expect(cache.decode(a)).toBe(firstA);
  cache.decode(c);
  expect(cache.decode(a)).toBe(firstA);
  expect(cache.decode(b)).not.toBe(firstB);
  const tiny = new SnapshotMemoryCache(1);
  expect(tiny.decode(a)).not.toBe(tiny.decode(a));
  expect(() => cache.decode({ ...a, payload: "invalid JSON" })).toThrow();
  expect(cache.decode(a)).not.toBe(firstA);
  expect(cache.decode(a).logs).toEqual(firstA.logs);
});
