import { test, expect } from "bun:test";
import { normalize, midnight } from "./calculations";
import { decodeGrmLogs } from "./grm-clock";
import { queryParts, mergeQueryParts, providerError } from "./grm-window";
import { selectQueryWindow } from "./query-window";
import { validReportPeriod, reportDays } from "./report-period";
test("31 dias inclusivos aceitos; janela técnica de 32 dias dividida sem lacunas", () => {
  expect(reportDays("2026-10-01", "2026-10-31")).toBe(31);
  expect(validReportPeriod("2026-10-01", "2026-10-31", "2026-11-09")).toBe(true);
  expect(validReportPeriod("2026-10-01", "2026-11-01", "2026-11-09")).toBe(false);
  expect(validReportPeriod("2026-11-09", "2026-11-09", "2026-11-09")).toBe(true);
  expect(validReportPeriod("2026-11-09", "2026-11-10", "2026-11-09")).toBe(false);
  const begin = midnight("2026-09-30"),
    end = midnight("2026-11-01");
  const parts = queryParts(begin, end);
  expect(parts).toHaveLength(2);
  expect(parts[0].begin).toBe(begin);
  expect(parts[0].end).toBe(parts[1].begin);
  expect(parts[1].end).toBe(end);
  expect(parts.every((p) => p.end - p.begin <= 16 * 86400000)).toBe(true);
  expect(queryParts(begin, midnight("2026-10-31"))).toHaveLength(1);
});
const zero = {
  id: 51514579,
  equipmentTag: "CB-315",
  reasonName: "EM CARREGAMENTO",
  statusType: "Operating",
  startDate: 1791270000000,
  endDate: 1791270000000,
  shift: "Turno Inativo",
};
const positive = { ...zero, endDate: 1791270135000, shift: "ADM" };
test("fragmento de turno de zero segundos no mesmo início não é sobreposição", () => {
  for (const rows of [
    [zero, positive],
    [positive, zero],
  ]) {
    const n = normalize(rows);
    expect(n.logs).toHaveLength(2);
    expect(n.logs.reduce((s, l) => s + (l.end! - l.start) / 1000, 0)).toBe(135);
  }
  expect(() => normalize([positive, { ...positive, endDate: positive.endDate + 1000 }])).toThrow(
    "sobrepostos",
  );
  expect(() => normalize([zero, { ...positive, equipmentTag: "OUTRO" }])).toThrow("divergentes");
});
test("conciliação entre partes deduplica intervalos sem somar cruzamento duas vezes", () => {
  const begin = midnight("2026-10-01"),
    end = midnight("2026-11-01"),
    now = midnight("2026-11-09");
  const raw = {
    ...positive,
    id: "cross",
    startDate: Date.parse("2026-10-15T22:00:00Z"),
    endDate: Date.parse("2026-10-16T04:00:00Z"),
  };
  const n = decodeGrmLogs(normalize([raw]));
  const p = {
    ...selectQueryWindow(n, begin, end, now),
    queryBegin: new Date(begin).toISOString(),
    queryEnd: new Date(end).toISOString(),
  };
  const merged = mergeQueryParts([p, p], begin, end, now);
  expect(merged.logs).toHaveLength(1);
  expect(merged.audit.duplicates).toBe(1);
  expect((merged.logs[0].end! - merged.logs[0].start) / 1000).toBe(21600);
});
test("422 sem Invalid Access Token não acusa token inválido", () => {
  expect(providerError(422, { message: "Invalid date range" })).toContain("parâmetros");
  expect(providerError(422, { message: "Invalid Access Token" })).toContain("token recusado");
});
