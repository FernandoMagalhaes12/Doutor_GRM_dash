import { test, expect } from "bun:test";
import { normalize, calculate, midnight } from "./calculations";
import { selectQueryWindow } from "./query-window";

const ms = Date.parse;
function row(id: string, start: string, end: string | null) {
  return { id, equipmentTag: "QA-A", reasonName: "FILA NO CARREGAMENTO", statusType: "Operating", startDate: ms(start), endDate: end === null ? null : ms(end) };
}
const begin = ms("2026-10-31T03:00:00Z"), end = ms("2026-11-03T10:00:00Z"), receivedAt = ms("2026-11-03T10:00:05Z");

test("resposta GRM com extras anteriores não invalida registros reais do recorte", () => {
  const selected = selectQueryWindow(normalize([
    row("extra", "2026-10-30T18:00:00Z", "2026-10-30T18:30:26Z"),
    row("border-old", "2026-10-30T23:00:00Z", "2026-10-31T03:00:00Z"),
    row("carry", "2026-10-31T02:00:00Z", "2026-11-01T04:00:00Z"),
    row("normal", "2026-11-02T04:00:00Z", "2026-11-02T05:00:00Z"),
    row("zero", "2026-10-31T03:00:00Z", "2026-10-31T03:00:00Z"),
    row("open", "2026-11-03T09:30:00Z", null),
  ]), begin, end, receivedAt);
  expect(selected.audit).toEqual({ received: 6, unique: 6, duplicates: 0, open: 1, accepted: 4, outsideQuery: 2, crossingBegin: 1, crossingEnd: 0 });
  expect(selected.logs.find(l => l.id === "carry")?.start).toBe(ms("2026-10-31T02:00:00Z"));
  const data = calculate(selected.logs, {from:"2026-11-01",to:"2026-11-03"}, end);
  expect(data.totalSeconds).toBe(7200);
  expect(data.totalStarts).toBe(1);
  expect(data.buckets[0].fullSeconds).toBe(3600);
  expect(data.open).toBe(1);
  expect(midnight("2026-11-01")).toBe(ms("2026-11-01T03:00:00Z"));
});

test("consulta histórica aceita cruzamento posterior e descarta extras após fim exclusivo", () => {
  const b = ms("2026-10-01T03:00:00Z"), e = ms("2026-10-02T03:00:00Z");
  const selected = selectQueryWindow(normalize([
    row("cross", "2026-10-02T02:00:00Z", "2026-10-02T04:00:00Z"),
    row("extra", "2026-10-02T03:00:00Z", "2026-10-02T05:00:00Z"),
  ]), b, e, receivedAt);
  expect(selected.audit.outsideQuery).toBe(1);
  expect(selected.audit.crossingEnd).toBe(1);
  const data = calculate(selected.logs, {from:"2026-10-01",to:"2026-10-01"}, e);
  expect(data.totalSeconds).toBe(3600);
  expect(data.buckets[0].fullSeconds).toBe(7200);
  expect(data.totalStarts).toBe(1);
});

test("tolerância de relógio usa recebimento; datas futuras e inválidas permanecem bloqueadas", () => {
  const crossing = normalize([row("cross", "2026-11-03T09:00:00Z", "2026-11-03T10:01:03Z")]);
  expect(selectQueryWindow(crossing, begin, end, receivedAt).audit.crossingEnd).toBe(1);
  expect(() => selectQueryWindow(normalize([row("future", "2026-11-03T10:01:06Z", null)]), begin, end, receivedAt)).toThrow("horários futuros");
  expect(() => selectQueryWindow(normalize([row("future-end", "2026-11-03T09:00:00Z", "2026-11-03T10:01:06Z")]), begin, end, receivedAt)).toThrow("horários futuros");
  expect(() => normalize([row("invalid", "2026-11-03T09:00:00Z", "2026-11-03T08:00:00Z")])).toThrow("horário final inválido");
  expect(() => selectQueryWindow(crossing, end, begin, receivedAt)).toThrow("janela de consulta inválida");
});