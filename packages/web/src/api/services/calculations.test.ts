import { test, expect } from "bun:test";
import {
  calculate,
  normalize,
  midnight,
  unionSeconds,
  type Log,
} from "./calculations";
const reference = await Bun.file(
  new URL("../../../../../tests/reference-fixture.json", import.meta.url),
).json();
const normalized = normalize(reference.raw);
const result = calculate(
  normalized.logs,
  { from: "2026-10-01", to: "2026-10-30" },
  Date.parse("2026-10-31T03:00:00Z"),
);
const pt = (s: string) => Number(s.replaceAll(".", "").replace(",", "."));
const rounded = (n: number) =>
  pt(
    new Intl.NumberFormat("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n),
  );
test("conciliação: 9.217 linhas, segundos recortados e inícios iguais ao CSV exportado do Momento 1", () => {
  expect(result.records.length).toBe(9217);
  expect(result.totalStarts).toBe(9216);
  for (const r of result.records) {
    expect(r.clippedSeconds).toBe(reference.clipped[r.key!]);
    expect(r.startedInPeriod).toBe(reference.counts[r.key!]);
  }
});
test("totais exatos e calendário iguais ao dashboard de referência", () => {
  expect(result.buckets.map((b) => b.seconds)).toEqual([
    1729906, 1637497, 577592,
  ]);
  expect(result.buckets.map((b) => b.starts)).toEqual([3861, 3300, 2055]);
  expect(result.queueSeconds).toBe(3367403);
  expect(result.totalSeconds).toBe(3944995);
  expect(result.totalCalendar).toBe(965618);
  expect(Number((result.queueCalendar / 3600).toFixed(2))).toBe(257.6);
});
test("90 cruzamentos diários por razão e 30 uniões de calendário iguais ao site de referência", () => {
  for (const [i, d] of result.days.entries()) {
    const r = reference.dailyReference[i],
      c = reference.calendarReference[i];
    for (let j = 0; j < 3; j++) {
      expect(rounded(d.seconds[j] / 3600)).toBe(pt(r[1 + j * 2]));
      expect(d.starts[j]).toBe(pt(r[2 + j * 2]));
      expect(rounded(d.calendar[j] / 3600)).toBe(pt(c[1 + j]));
    }
    expect(rounded(d.queueSeconds / 3600)).toBe(pt(r[7]));
    expect(rounded(d.totalSeconds / 3600)).toBe(pt(r[9]));
    expect(rounded(d.queueCalendar / 3600)).toBe(pt(c[4]));
    expect(rounded(d.totalCalendar / 3600)).toBe(pt(c[5]));
  }
});
test("timezone explícito e união de intervalos simultâneos", () => {
  expect(new Date(midnight("2026-10-01")).toISOString()).toBe(
    "2026-10-01T03:00:00.000Z",
  );
  expect(
    unionSeconds([
      [1000, 5000],
      [3000, 7000],
      [10000, 13000],
    ]),
  ).toBe(9);
  const start = midnight("2026-10-01");
  const logs: Log[] = [
    {
      id: "1",
      tag: "A",
      reason: "FILA NO CARREGAMENTO",
      status: "Operating",
      shift: "ADM",
      location: "",
      start,
      end: start + 3600000,
    },
    {
      id: "2",
      tag: "B",
      reason: "FILA NO CARREGAMENTO",
      status: "Operating",
      shift: "ADM",
      location: "",
      start,
      end: start + 3600000,
    },
  ];
  const r = calculate(
    logs,
    { from: "2026-10-01", to: "2026-10-01" },
    start + 86400000,
  );
  expect(r.queueSeconds).toBe(7200);
  expect(r.queueCalendar).toBe(3600);
});
test("duplicatas idênticas removidas; divergência, datas e formato inválidos bloqueados", () => {
  const raw = reference.raw[0];
  expect(normalize([raw, raw]).audit.duplicates).toBe(1);
  expect(() => normalize([raw, { ...raw, equipmentTag: "Outra" }])).toThrow();
  expect(() =>
    normalize([{ ...raw, endDate: raw.startDate - 1000 }]),
  ).toThrow();
  expect(() => normalize({ data: [] })).toThrow();
});
test("cruzamento diário e filtro de equipamento preservam recorte; abertos não somam duração", () => {
  const r = calculate(
    normalized.logs,
    { from: "2026-10-01", to: "2026-10-01", tag: "CB-349" },
    Date.parse("2026-10-02T03:00:00Z"),
  );
  expect(r.records.every((l) => l.tag === "CB-349")).toBe(true);
  const carry = r.records.find((l) => l.id === "51309909")!;
  expect(carry.clippedSeconds).toBe(1522);
  expect(carry.startedInPeriod).toBe(false);
  const open = normalize([{ ...reference.raw[0], endDate: null }]);
  const x = calculate(open.logs, { from: "2026-10-01", to: "2026-10-01" });
  expect(x.totalSeconds).toBe(0);
  expect(x.open).toBe(1);
});
