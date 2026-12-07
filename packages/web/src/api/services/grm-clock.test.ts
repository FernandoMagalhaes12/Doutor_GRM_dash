import { test, expect } from "bun:test";
import { normalize, midnight } from "./calculations";
import { calculateAnalysis } from "./analysis";
import { localDate } from "../../web/lib/format";
import { decodeGrmClock, decodeGrmLogs, readGrmSnapshot, GRM_CLOCK_VERSION } from "./grm-clock";
import { selectQueryWindow } from "./query-window";
function raw(id: string, begin: string, end: string | null, reason = "MOVIMENTANDO VAZIO") {
  return {
    id,
    equipmentTag: "CB-327",
    reasonName: reason,
    statusType: "Operating",
    startDate: Date.parse(begin),
    endDate: end === null ? null : Date.parse(end),
  };
}
test("CB-327: horários dos IDs coincidem com as imagens GRM, sem alterar durações", () => {
  const logs = decodeGrmLogs(
    normalize([
      raw("52971496", "2026-11-06T08:26:00Z", "2026-11-06T08:40:49Z", "DISPONIVEL PARA OPERAR"),
      raw("52972338", "2026-11-06T08:40:49Z", "2026-11-06T08:45:52Z"),
    ]),
  ).logs;
  expect(localDate(logs[0].start)).toContain("08:26:00");
  expect(localDate(logs[0].end!)).toContain("08:40:49");
  expect(localDate(logs[1].start)).toContain("08:40:49");
  expect(logs[1].start).toBe(Date.parse("2026-11-06T11:40:49Z"));
  expect(logs[1].sourceStartDate).toBe(1793954449000);
  expect((logs[0].end! - logs[0].start) / 1000).toBe(889);
  expect((logs[1].end! - logs[1].start) / 1000).toBe(303);
});
test("meia-noite GRM: recorte diário, inícios, h-equipamento e calendário usam o relógio corrigido", () => {
  const n = decodeGrmLogs(
    normalize([
      raw("cross", "2026-11-05T23:50:00Z", "2026-11-06T00:10:00Z"),
      raw("early", "2026-11-06T00:15:00Z", "2026-11-06T00:25:00Z"),
      raw("open", "2026-11-06T08:40:49Z", null),
    ]),
  );
  const r = calculateAnalysis(
    n.logs,
    { from: "2026-11-06", to: "2026-11-06" },
    Date.parse("2026-11-06T15:00:00Z"),
  );
  expect(r.totalSeconds).toBe(1200);
  expect(r.totalCalendar).toBe(1200);
  expect(r.totalStarts).toBe(1);
  expect(r.open).toBe(1);
  expect(r.records.find((l) => l.id === "cross")?.seconds).toBe(1200);
  expect(r.records.find((l) => l.id === "cross")?.clippedSeconds).toBe(600);
  expect(r.records.find((l) => l.id === "early")?.startedInPeriod).toBe(true);
  const two = calculateAnalysis(
    n.logs,
    { from: "2026-11-05", to: "2026-11-06" },
    Date.parse("2026-11-06T15:00:00Z"),
  );
  expect(two.categories.days.map((d) => d.totalSeconds)).toEqual([600, 1200]);
});
test("datas futuras são validadas após decodificação do relógio dos registros", () => {
  expect(decodeGrmClock(Date.parse("2026-11-06T00:00:00Z"))).toBe(midnight("2026-11-06"));
  const n = decodeGrmLogs(normalize([raw("future", "2026-11-06T08:40:49Z", null)]));
  expect(() =>
    selectQueryWindow(
      n,
      midnight("2026-11-06"),
      midnight("2026-11-07"),
      Date.parse("2026-11-06T11:30:00Z"),
    ),
  ).toThrow("horários futuros");
});
test("cache antigo é adaptado uma vez; valores brutos e snapshot versionado não sofrem dupla conversão", () => {
  const n = normalize([raw("52972338", "2026-11-06T08:40:49Z", "2026-11-06T08:45:52Z")]);
  const old = {
    ...selectQueryWindow(
      n,
      midnight("2026-11-05"),
      Date.parse("2026-11-06T12:00:00Z"),
      Date.parse("2026-11-06T12:00:00Z"),
    ),
    queryBegin: "2026-11-05T03:00:00Z",
    queryEnd: "2026-11-06T12:00:00Z",
  };
  const converted = readGrmSnapshot(old, Date.parse("2026-11-06T12:00:00Z"));
  expect(converted.clockVersion).toBe(GRM_CLOCK_VERSION);
  expect(localDate(converted.logs[0].start)).toContain("08:40:49");
  expect(converted.queryEnd).toBe("2026-11-06T12:00:00.000Z");
  expect(converted.queryBegin).toBe("2026-11-05T03:00:00.000Z");
  expect(readGrmSnapshot(converted, Date.parse("2026-11-06T13:00:00Z"))).toBe(converted);
  const fractional = readGrmSnapshot(
    { ...converted, queryEnd: "2026-11-06T12:00:00.822Z" },
    Date.parse("2026-11-06T13:00:00Z"),
  );
  expect(fractional.queryEnd).toBe("2026-11-06T12:00:00.000Z");
  expect(fractional.logs[0].start).toBe(converted.logs[0].start);
  expect(old.logs[0].start).toBe(1793954449000);
});
