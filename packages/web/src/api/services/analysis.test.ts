import { test, expect } from "bun:test";
import { calculateAnalysis } from "./analysis";
import {
  ANALYSIS_CATALOGUE,
  AWAITING_MAINTENANCE,
  MAINTENANCE_GROUPS,
  classifyForAnalysis,
} from "./analysis-catalogue";
import { CATALOGUE, classify, reasonKey } from "./catalogue";
import { calculate, normalize, REASONS, midnight, unionSeconds, type Log } from "./calculations";
const date = "2026-10-01",
  b = midnight(date),
  end = b + 86400000;
function log(
  id: string,
  reason: string,
  start = b,
  finish: number | null = b + 3600000,
  tag = "A",
  status = "Operating",
  shift = "ADM",
): Log {
  return {
    id,
    tag,
    reason,
    status,
    shift,
    location: "QA",
    start,
    end: finish,
    key: `${id}:${start}:${finish ?? "open"}`,
  };
}
test("77 situations, root groups exacts et correspondance explicite des codes", () => {
  expect(CATALOGUE).toHaveLength(77);
  expect(new Set(CATALOGUE.map((r) => r.key)).size).toBe(77);
  expect(classify("AG PARE/SIGA").group).toBe("Parada Operacional");
  expect(classify("AG PARE/SIGA (cód. 7013)").key).toBe("AG PARE/SIGA");
  expect(classify("PESAGEM").key).toBe(reasonKey("PESAGEM (cód. 2911)"));
  expect(classify("LUBRIFICACAO EQUIPAMENTO").group).toBe("Operação");
  expect(classify("AG MANUTENCAO").group).toBe("Parada Operacional");
  expect(classify("EXEC MANUT PREVENTIVA").group).toBe("Manutenção preventiva");
  expect(classify("EXEC MANUT CORRETIVA").group).toBe("Manutenção corretiva");
  expect(classify("SITUACAO NOVA").group).toBe("Não catalogado");
  expect(classifyForAnalysis(" ag manutenção ").group).toBe(AWAITING_MAINTENANCE);
  expect(
    ANALYSIS_CATALOGUE.filter((row, i) => row.group !== CATALOGUE[i].group).map((row) => row.key),
  ).toEqual(["AG MANUTENCAO"]);
  for (const row of ANALYSIS_CATALOGUE) {
    const r = calculateAnalysis(
      [log(row.key, row.name)],
      { from: date, to: date, reasons: [row.key] },
      end,
    );
    expect(r.totalSeconds).toBe(3600);
    expect(r.totalStarts).toBe(1);
    expect(r.totalCalendar).toBe(3600);
    expect(r.categories.buckets.find((b) => b.name === row.group)?.seconds).toBe(3600);
    expect(r.records[0].reason).toBe(row.name);
  }
});
test("heures exactes, h-equipment, calendar union et filtres multiples identiques partout", () => {
  const logs = [
    log("1", "PRODUZINDO/OPERANDO", b, b + 3600000),
    log("2", "PRODUZINDO/OPERANDO", b, b + 3600000, "B"),
    log("3", "MAU TEMPO", b, b + 1800000, "C", "Operational Downtime"),
    log("4", "EXEC MANUT CORRETIVA", b + 3600000, b + 7200000, "D", "Maintenance", "NOITE"),
    log("5", "SITUACAO NOVA", b + 7200000, b + 7500000),
  ];
  const r = calculateAnalysis(logs, { from: date, to: date }, end);
  expect(r.totalSeconds).toBe(12900);
  expect(r.totalCalendar).toBe(7500);
  expect(r.unknownRecords).toBe(1);
  const s = calculateAnalysis(
    logs,
    { from: date, to: date, reasons: ["PRODUZINDO/OPERANDO", "MAU TEMPO"] },
    end,
  );
  expect(s.totalSeconds).toBe(9000);
  expect(s.totalCalendar).toBe(3600);
  expect(s.totalStarts).toBe(3);
  expect(s.records.reduce((a, b) => a + b.clippedSeconds, 0)).toBe(s.totalSeconds);
  expect(s.equipment.reduce((a, b) => a + b.seconds, 0)).toBe(s.totalSeconds);
  expect(s.pareto.at(-1)?.cumulative).toBe(100);
  expect(s.categories.days[0].totalSeconds).toBe(s.totalSeconds);
  const t = calculateAnalysis(
    logs,
    {
      from: date,
      to: date,
      groups: ["Manutenção corretiva"],
      tag: "D",
      status: "Maintenance",
      shift: "NOITE",
    },
    end,
  );
  expect(t.totalSeconds).toBe(3600);
  expect(t.records).toHaveLength(1);
  const empty = calculateAnalysis(logs, { from: date, to: date, reasons: ["NEBLINA"] }, end);
  expect(empty.totalSeconds).toBe(0);
  expect(empty.situations.buckets[0].key).toBe("NEBLINA");
});
test("carry-in, partição diária, duração completa na média e abertos excluídos", () => {
  const logs = [
    log("carry", "MAU TEMPO", b - 1800000, b + 1800000),
    log("cross", "PRODUZINDO/OPERANDO", b + 84600000, end + 3600000),
    log("open", "MAU TEMPO", b + 1000, null),
    log("zero", "MAU TEMPO", b + 1000, b + 1000),
  ];
  const r = calculateAnalysis(logs, { from: date, to: date }, end);
  expect(r.totalSeconds).toBe(3600);
  expect(r.totalStarts).toBe(2);
  expect(r.fullSeconds).toBe(5400);
  expect(r.averageSeconds).toBe(2700);
  expect(r.open).toBe(1);
  expect(r.records.find((l) => l.id === "carry")?.startedInPeriod).toBe(false);
  expect(r.records.find((l) => l.id === "cross")?.seconds).toBe(5400);
  expect(r.records.find((l) => l.id === "cross")?.clippedSeconds).toBe(1800);
  const two = calculateAnalysis(logs, { from: date, to: "2026-10-02" }, end + 86400000);
  expect(two.categories.days.map((d) => d.totalSeconds)).toEqual([3600, 3600]);
});
test("índice diário equivale à varredura integral em bordas, frações, intervalos longos e dias futuros", () => {
  const logs = [log("long", "MAU TEMPO", b - 86400000, b + 32 * 86400000)];
  for (let i = 0; i < 31; i++) {
    const s = b + i * 86400000,
      reason = CATALOGUE[i % 12].name;
    logs.push(log(`zero-${i}`, reason, s, s));
    logs.push(log(`edge-${i}`, reason, s - 1000, s + 0.5));
    logs.push(log(`cross-${i}`, reason, s + 84600000, s + 88200000));
    logs.push(log(`open-${i}`, reason, s + 1000, null));
  }
  const finish = b + 10 * 86400000 + 43200000;
  const result = calculateAnalysis(logs, { from: date, to: "2026-10-31" }, finish);
  for (const aggregate of [result.situations, result.categories, result.primary]) {
    aggregate.days.forEach((day, d) => {
      const s = b + d * 86400000,
        e = Math.min(s + 86400000, finish);
      const all: [number, number][] = [];
      aggregate.buckets.forEach((bucket, i) => {
        const intervals: [number, number][] = [];
        let seconds = 0,
          starts = 0;
        for (const l of logs) {
          if (l.end === null || l.start >= finish) continue;
          const c = classify(l.reason);
          const key =
            aggregate === result.categories
              ? c.group
              : aggregate === result.primary &&
                  !result.primary.buckets.some((row) => row.key === reasonKey(l.reason))
                ? "__remaining"
                : reasonKey(l.reason);
          if (key !== bucket.key) continue;
          if (l.start >= s && l.start < e) starts++;
          const a = Math.max(s, l.start),
            z = Math.min(e, l.end);
          if (z > a) {
            seconds += (z - a) / 1000;
            intervals.push([a, z]);
          }
        }
        expect(day.seconds[i]).toBe(seconds);
        expect(day.starts[i]).toBe(starts);
        expect(day.calendar[i]).toBe(unionSeconds(intervals));
        all.push(...intervals);
      });
      expect(day.totalCalendar).toBe(unionSeconds(all));
    });
  }
});
test("Pareto top8 + autres preserves total and cumulative denominator", () => {
  const logs = CATALOGUE.slice(0, 12).map((r, i) =>
    log(String(i), r.name, b, b + (i + 1) * 1000, String(i)),
  );
  const r = calculateAnalysis(logs, { from: date, to: date }, end);
  expect(r.pareto).toHaveLength(9);
  expect(r.pareto.at(-1)?.members).toBe(4);
  expect(r.pareto.reduce((a, b) => a + b.seconds, 0)).toBe(r.totalSeconds);
  expect(r.pareto.at(-1)?.cumulative).toBe(100);
});
test("regression: nouveau moteur reproduit exactement les 9.217 lignes et 90 croisements filas", async () => {
  const ref = await Bun.file(
    new URL("../../../../../tests/reference-fixture.json", import.meta.url),
  ).json();
  const logs = normalize(ref.raw).logs,
    filters = { from: date, to: "2026-10-30" },
    asOf = Date.parse("2026-10-31T03:00:00Z");
  const old = calculate(logs, filters, asOf),
    r = calculateAnalysis(logs, { ...filters, reasons: [...REASONS] }, asOf);
  expect(r.totalSeconds).toBe(old.totalSeconds);
  expect(r.totalStarts).toBe(old.totalStarts);
  expect(r.totalCalendar).toBe(old.totalCalendar);
  expect(r.records).toHaveLength(9217);
  for (const reason of REASONS) {
    const n = r.situations.buckets.find((b) => b.key === reason)!,
      o = old.buckets.find((b) => b.reason === reason)!;
    expect([n.seconds, n.starts, n.fullSeconds, n.calendar]).toEqual([
      o.seconds,
      o.starts,
      o.fullSeconds,
      o.calendar,
    ]);
    const i = r.situations.buckets.indexOf(n),
      j = old.buckets.indexOf(o);
    r.situations.days.forEach((d, k) => {
      expect([d.seconds[i], d.starts[i], d.calendar[i]]).toEqual([
        old.days[k].seconds[j],
        old.days[k].starts[j],
        old.days[k].calendar[j],
      ]);
    });
  }
  r.records.forEach((l) => {
    expect(l.clippedSeconds).toBe(ref.clipped[l.key]);
    expect(l.startedInPeriod).toBe(ref.counts[l.key]);
  });
});

test("manutenção reúne espera, preventiva e corretiva sem dupla contagem", () => {
  const logs = [
    log("waiting", "AG MANUTENCAO", b, b + 600_000, "A", "Operational Downtime"),
    log("planned", "EXEC MANUT PREVENTIVA", b, b + 900_000),
    log("corrective", "EXEC MANUT CORRETIVA", b, b + 1_200_000),
    log("stop", "MAU TEMPO", b, b + 300_000, "B", "Operational Downtime"),
  ];
  const dates = { from: date, to: date };
  const all = calculateAnalysis(logs, dates, end);
  const maintenance = calculateAnalysis(logs, { ...dates, groups: [...MAINTENANCE_GROUPS] }, end);
  const waiting = calculateAnalysis(logs, { ...dates, groups: [AWAITING_MAINTENANCE] }, end);
  const downtime = calculateAnalysis(logs, { ...dates, groups: ["Parada Operacional"] }, end);
  expect(maintenance.records.map((r) => r.id).sort()).toEqual(["corrective", "planned", "waiting"]);
  expect(maintenance.totalSeconds).toBe(2700);
  expect(maintenance.totalCalendar).toBe(1200);
  expect(waiting.records).toHaveLength(1);
  expect(waiting.records[0]).toMatchObject({
    reason: "AG MANUTENCAO",
    status: "Operational Downtime",
    group: AWAITING_MAINTENANCE,
  });
  expect(waiting.situations.buckets.map((b) => b.key)).toEqual(["AG MANUTENCAO"]);
  expect(downtime.records.map((r) => r.id)).toEqual(["stop"]);
  expect(maintenance.totalSeconds + downtime.totalSeconds).toBe(all.totalSeconds);
  expect(maintenance.totalStarts + downtime.totalStarts).toBe(all.totalStarts);
});
