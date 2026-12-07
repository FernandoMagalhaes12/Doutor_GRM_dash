import { expect, test } from "bun:test";
import { calculateAnalysis } from "./analysis";
import { midnight, nextDay, type Log } from "./calculations";
import { DEFAULT_POLICY, policyOn, shiftPolicySchema, type PolicyVersion } from "./shift-policy";
import { isParticipationEvidence, TURN_CHANGE, adjustTurnChanges } from "./shift-adjustment";

function at(date: string, time: string) {
  const [h, m] = time.split(":").map(Number);
  return midnight(date) + (h * 60 + m) * 60000;
}
function log(
  id: string,
  reason: string,
  date: string,
  start: string,
  endDate: string,
  end: string | null,
  tag = "A",
): Log {
  const s = at(date, start),
    e = end === null ? null : at(endDate, end);
  return {
    id,
    tag,
    reason,
    start: s,
    end: e,
    shift: "ADM",
    status: "Operating",
    location: "QA",
    key: `${id}:${s}:${e ?? "open"}`,
    sourceStartDate: s - 10800000,
    sourceEndDate: e === null ? null : e - 10800000,
  };
}
function run(
  logs: Log[],
  from = "2026-11-09",
  to = "2026-11-10",
  extra: Partial<{
    end: number;
    now: number;
    begin: number;
    versions: PolicyVersion[];
    mode: "original" | "adjusted";
    reasons: string[];
    tag: string;
    shift: string;
    status: string;
  }> = {},
) {
  const end = extra.end ?? at(nextDay(to), "07:00"),
    now = extra.now ?? end + 3600000;
  return calculateAnalysis(
    logs,
    {
      from,
      to,
      mode: extra.mode ?? "adjusted",
      reasons: extra.reasons,
      tag: extra.tag,
      shift: extra.shift,
      status: extra.status,
    },
    end,
    {
      versions: extra.versions ?? [DEFAULT_POLICY],
      revision: "QA",
      coverage: { begin: extra.begin ?? midnight(nextDay(from, -1)), end, now },
    },
  );
}
test("segunda parcial: troca diurna longa não recebe teto; distribuição usa total ajustado com manutenção", () => {
  const logs = [
    log("turn-long", TURN_CHANGE, "2026-11-09", "00:00", "2026-11-09", "12:00"),
    log("op-other", "PRODUZINDO/OPERANDO", "2026-11-09", "07:00", "2026-11-09", "12:00", "B"),
    log("maintenance", "EXEC MANUT CORRETIVA", "2026-11-09", "00:00", "2026-11-09", "12:00", "C"),
    log(
      "operator",
      "TROCA DE OPERADOR/INSPECAO",
      "2026-11-09",
      "00:00",
      "2026-11-09",
      "02:00",
      "D",
    ),
  ];
  const extra = { end: at("2026-11-09", "12:00"), now: at("2026-11-09", "12:00") };
  const adjusted = run(logs, "2026-11-09", "2026-11-09", extra);
  const original = run(logs, "2026-11-09", "2026-11-09", { ...extra, mode: "original" });
  const target = adjusted.records.find((r) => r.id === "turn-long")!;
  expect(target.clippedSeconds).toBe(12 * 3600);
  expect(target.adjustedClippedSeconds).toBe(5 * 3600);
  expect(target.excludedSeconds).toBe(7 * 3600);
  expect(target.retainedIntervals).toEqual([
    [at("2026-11-09", "07:00"), at("2026-11-09", "12:00")],
  ]);
  expect(adjusted.totalSeconds).toBe(22 * 3600);
  expect(original.totalSeconds).toBe(31 * 3600);
  expect(adjusted.pareto.find((b) => b.key === TURN_CHANGE)!.share).toBeCloseTo((5 / 22) * 100, 10);
  expect(original.pareto.find((b) => b.key === TURN_CHANGE)!.share).toBeCloseTo(
    (12 / 31) * 100,
    10,
  );
  expect(adjusted.records.find((r) => r.id === "maintenance")!.analysisSeconds).toBe(12 * 3600);
  expect(adjusted.records.find((r) => r.id === "operator")!.analysisSeconds).toBe(0);
  expect(adjusted.shiftAudit.pendingSeconds).toBe(0);
  expect(adjusted.shiftAudit.provisionalExcludedSeconds).toBe(0);
  expect(adjusted.totalStarts).toBe(original.totalStarts);
  expect(adjusted.averageSeconds).toBe(original.averageSeconds);
});
test("sem participação noturna: retirar noite, retomar troca às 07:00 sem editar GRM", () => {
  const l = log("turn", TURN_CHANGE, "2026-11-09", "18:00", "2026-11-10", "08:00");
  const r = run([l]);
  expect(r.totalSeconds).toBe(3600);
  expect(r.records[0].seconds).toBe(14 * 3600);
  expect(r.records[0].clippedSeconds).toBe(14 * 3600);
  expect(r.records[0].excludedSeconds).toBe(13 * 3600);
  expect(r.records[0].start).toBe(l.start);
  expect(r.records[0].sourceStartDate).toBe(l.sourceStartDate);
  expect(r.records[0].retainedIntervals).toEqual([
    [at("2026-11-10", "07:00"), at("2026-11-10", "08:00")],
  ]);
});
test("participação individual preserva troca entre turnos e até 04:20, sem contaminar outro equipamento", () => {
  const logs = [
    log("t1", TURN_CHANGE, "2026-11-09", "17:00", "2026-11-09", "20:00"),
    log("op", "EM CARREGAMENTO", "2026-11-09", "20:00", "2026-11-09", "21:00"),
    log("t2", TURN_CHANGE, "2026-11-09", "21:00", "2026-11-10", "08:00"),
    log("b", TURN_CHANGE, "2026-11-09", "18:00", "2026-11-10", "08:00", "B"),
  ];
  const r = run(logs, undefined, undefined, { reasons: [TURN_CHANGE] });
  expect(r.records.find((l) => l.id === "t1")!.adjustedClippedSeconds).toBe(3 * 3600);
  expect(r.records.find((l) => l.id === "t2")!.adjustedClippedSeconds).toBe(8 * 3600 + 20 * 60);
  expect(r.records.find((l) => l.id === "b")!.adjustedClippedSeconds).toBe(3600);
  expect(
    r.shiftAudit.sessions.find((s) => s.tag === "A" && s.date === "2026-11-09")!.evidenceId,
  ).toBe("op");
  expect(r.shiftAudit.sessions.find((s) => s.tag === "B" && s.date === "2026-11-09")!.state).toBe(
    "Sem participação",
  );
});
test("manutenção e aguardando manutenção não comprovam noturno e mantêm horas integrais", () => {
  const logs = [
    log("t", TURN_CHANGE, "2026-11-09", "18:00", "2026-11-09", "20:00"),
    log("m", "EXEC MANUT CORRETIVA", "2026-11-09", "20:00", "2026-11-09", "21:00"),
    log("ag", "AG MANUTENCAO", "2026-11-09", "21:00", "2026-11-09", "22:00"),
    log("p", "EXEC MANUT PREVENTIVA", "2026-11-09", "22:00", "2026-11-09", "23:00"),
  ];
  const r = run(logs);
  expect(r.totalSeconds).toBe(3 * 3600);
  for (const l of r.records.filter((l) => l.reason !== TURN_CHANGE))
    expect(l.adjustedClippedSeconds).toBe(l.clippedSeconds);
  expect(r.shiftAudit.sessions[0].state).toBe("Sem participação");
  expect(
    isParticipationEvidence(
      log("civil", "MANUT DE SUMP/CANAL", "2026-11-09", "20:00", "2026-11-09", "21:00"),
    ),
  ).toBe(true);
});
test("sexta termina às 03:20 de sábado; madrugada não comprova sábado diurno", () => {
  const r = run(
    [
      log("op", "MAU TEMPO", "2026-11-06", "18:00", "2026-11-06", "19:00"),
      log("t", TURN_CHANGE, "2026-11-06", "19:00", "2026-11-07", "08:00"),
      log("night", "EM CARREGAMENTO", "2026-11-07", "01:00", "2026-11-07", "02:00", "B"),
      log("b", TURN_CHANGE, "2026-11-07", "03:20", "2026-11-07", "16:00", "B"),
    ],
    "2026-11-06",
    "2026-11-07",
    { reasons: [TURN_CHANGE] },
  );
  expect(r.records.find((l) => l.id === "t")!.adjustedClippedSeconds).toBe(8 * 3600 + 20 * 60);
  expect(r.records.find((l) => l.id === "b")!.adjustedClippedSeconds).toBe(0);
  expect(r.shiftAudit.sessions.find((s) => s.kind === "Sábado" && s.tag === "B")!.state).toBe(
    "Sem participação",
  );
});
test("sábado trabalhado por equipamento: evidência de parada preserva 07:00–16:00", () => {
  const r = run(
    [
      log("t", TURN_CHANGE, "2026-11-07", "00:00", "2026-11-07", "10:00"),
      log("op", "FILA NO CARREGAMENTO", "2026-11-07", "10:00", "2026-11-07", "11:00"),
      log("t2", TURN_CHANGE, "2026-11-07", "11:00", "2026-11-07", "23:00"),
      log("b", TURN_CHANGE, "2026-11-07", "00:00", "2026-11-07", "23:00", "B"),
    ],
    "2026-11-07",
    "2026-11-07",
    { reasons: [TURN_CHANGE] },
  );
  expect(r.records.find((l) => l.id === "t")!.adjustedClippedSeconds).toBe(3 * 3600);
  expect(r.records.find((l) => l.id === "t2")!.adjustedClippedSeconds).toBe(5 * 3600);
  expect(r.records.find((l) => l.id === "b")!.adjustedClippedSeconds).toBe(0);
});
test("turno em andamento: desconto provisório volta quando chega participação", () => {
  const t = log("t", TURN_CHANGE, "2026-11-09", "18:00", "2026-11-09", "20:00"),
    end = at("2026-11-09", "21:00");
  const a = run([t], "2026-11-09", "2026-11-09", { end, now: end });
  expect(a.totalSeconds).toBe(0);
  expect(a.shiftAudit.provisionalExcludedSeconds).toBe(7200);
  const b = run(
    [t, log("op", "EM CARREGAMENTO", "2026-11-09", "20:00", "2026-11-09", null)],
    "2026-11-09",
    "2026-11-09",
    { end, now: end, reasons: [TURN_CHANGE] },
  );
  expect(b.totalSeconds).toBe(7200);
  expect(b.shiftAudit.provisionalExcludedSeconds).toBe(0);
  expect(b.shiftAudit.sessions[0].state).toBe("Confirmado");
});
test("janela histórica sem madrugada final: preservar noturno pendente, não inferir ausência", () => {
  const t = log("t", TURN_CHANGE, "2026-11-09", "18:00", "2026-11-09", "23:00");
  const r = run([t], "2026-11-09", "2026-11-09", {
    end: midnight("2026-11-10"),
    now: midnight("2026-11-12"),
  });
  expect(r.totalSeconds).toBe(5 * 3600);
  expect(r.shiftAudit.pendingSeconds).toBe(5 * 3600);
  expect(r.shiftAudit.sessions[0].state).toBe("Pendente de cobertura");
});
test("meia-noite usa participação do dia anterior; filtros de turno/estado não removem evidência", () => {
  const op = log("op", "EM CARREGAMENTO", "2026-11-09", "20:00", "2026-11-09", "21:00");
  op.shift = "NOITE";
  const t = log("t", TURN_CHANGE, "2026-11-09", "21:00", "2026-11-10", "08:00");
  const r = run([t, op], "2026-11-10", "2026-11-10", {
    reasons: [TURN_CHANGE],
    shift: "ADM",
    status: "Operating",
  });
  expect(r.totalSeconds).toBe(5 * 3600 + 20 * 60);
  expect(r.totalStarts).toBe(0);
  expect(r.records[0].startedInPeriod).toBe(false);
});
test("evidência deve ter duração positiva; pontuais e futura fora do intervalo não qualificam", () => {
  const logs = [
    log("t", TURN_CHANGE, "2026-11-09", "18:00", "2026-11-10", "07:00"),
    log("zero", "EM CARREGAMENTO", "2026-11-09", "19:00", "2026-11-09", "19:00"),
    log("edge", "EM CARREGAMENTO", "2026-11-10", "04:20", "2026-11-10", "05:00"),
  ];
  const r = run(logs, undefined, undefined, { reasons: [TURN_CHANGE] });
  expect(r.totalSeconds).toBe(0);
  expect(r.shiftAudit.sessions[0].state).toBe("Sem participação");
});
test("situação desconhecida à noite gera pendência, sem tratar como manutenção ou operação", () => {
  const r = run(
    [
      log("t", TURN_CHANGE, "2026-11-09", "18:00", "2026-11-10", "08:00"),
      log("unknown", "NOVO ESTADO", "2026-11-09", "19:00", "2026-11-09", "20:00"),
    ],
    undefined,
    undefined,
    { reasons: [TURN_CHANGE] },
  );
  expect(r.shiftAudit.sessions[0].state).toBe("Pendente de cobertura");
  expect(r.totalSeconds).toBe(11 * 3600 + 20 * 60);
});
test("domingo preserva apenas a janela de sábado para equipamento com evidência", () => {
  const logs = [
    log("t", TURN_CHANGE, "2026-11-08", "00:00", "2026-11-08", "12:00"),
    log("op", "MAU TEMPO", "2026-11-08", "12:00", "2026-11-08", "13:00"),
    log("b", TURN_CHANGE, "2026-11-08", "00:00", "2026-11-08", "12:00", "B"),
  ];
  const r = run(logs, "2026-11-08", "2026-11-08", { reasons: [TURN_CHANGE] });
  expect(r.records.find((l) => l.id === "t")!.adjustedClippedSeconds).toBe(5 * 3600);
  expect(r.records.find((l) => l.id === "b")!.adjustedClippedSeconds).toBe(0);
  expect(r.shiftAudit.sessions.find((s) => s.tag === "A")!.state).toBe("Confirmado");
});
test("fim de semana recorta paradas por equipamento e preserva operação e manutenção", () => {
  const sat = "2026-11-07",
    sun = "2026-11-08",
    mon = "2026-11-09";
  const logs = [
    log("from-saturday", "MAU TEMPO", sat, "15:00", sun, "06:00", "B"),
    log("after-window", "MAU TEMPO", sun, "17:00", mon, "08:00", "B"),
    log("active-turn", TURN_CHANGE, sun, "00:00", mon, "08:00"),
    log("idle-turn", TURN_CHANGE, sun, "00:00", mon, "08:00", "B"),
    log("op", "PRODUZINDO/OPERANDO", sun, "10:00", sun, "11:00"),
    log("late-op", "PRODUZINDO/OPERANDO", sun, "16:00", sun, "17:00", "B"),
    log("waiting", "AG MANUTENCAO", sun, "00:00", mon, "07:00", "B"),
    log("corrective", "EXEC MANUT CORRETIVA", sun, "08:00", sun, "12:00", "B"),
    log("preventive", "EXEC MANUT PREVENTIVA", sun, "08:00", sun, "12:00", "B"),
  ];
  const adjusted = run(logs, sat, mon);
  const original = run(logs, sat, mon, { mode: "original" });
  const hours = (id: string) => adjusted.records.find((r) => r.id === id)!.analysisSeconds / 3600;
  expect(hours("from-saturday")).toBe(1);
  expect(hours("after-window")).toBe(1);
  expect(hours("active-turn")).toBe(10);
  expect(hours("idle-turn")).toBe(1);
  expect(hours("op")).toBe(1);
  expect(hours("late-op")).toBe(1);
  expect(hours("waiting")).toBe(31);
  expect(hours("corrective")).toBe(4);
  expect(hours("preventive")).toBe(4);
  expect(adjusted.totalSeconds).toBe(
    adjusted.records.reduce((sum, r) => sum + r.analysisSeconds, 0),
  );
  expect(adjusted.shiftAudit.excludedSeconds).toBe(original.totalSeconds - adjusted.totalSeconds);
  expect(adjusted.shiftAudit.daily.reduce((sum, r) => sum + r.excludedSeconds, 0)).toBe(
    adjusted.shiftAudit.excludedSeconds,
  );
  expect(run(logs, sun, sun, { reasons: [TURN_CHANGE], tag: "A" }).totalSeconds).toBe(9 * 3600);
  expect(run(logs, mon, mon, { reasons: ["MAU TEMPO"] }).totalSeconds).toBe(3600);
  expect(original.records.find((r) => r.id === "after-window")!.analysisSeconds).toBe(15 * 3600);
});
test("domingo usa horários vigentes e não desconta por ausência quando essa janela tem cobertura pendente", () => {
  const sun = "2026-11-08";
  const logs = [log("turn", TURN_CHANGE, sun, "00:00", sun, "23:00")];
  const versions = [
    { ...DEFAULT_POLICY, id: "custom", saturdayStart: "09:00", saturdayEnd: "12:00" },
  ];
  const r = run(logs, sun, sun, { versions, begin: at(sun, "10:00") });
  expect(r.totalSeconds).toBe(3 * 3600);
  expect(r.shiftAudit.pendingSeconds).toBe(3 * 3600);
  expect(r.records[0].retainedIntervals).toEqual([[at(sun, "09:00"), at(sun, "12:00")]]);
  expect(r.shiftAudit.sessions.find((s) => s.kind === "Domingo")!.state).toBe(
    "Pendente de cobertura",
  );
});
test("mudança de vigência e escala 5x2: diurno sem extras e sábado desativado", () => {
  const p = {
    ...DEFAULT_POLICY,
    id: "new",
    createdAt: 1,
    effectiveFrom: "2026-11-10",
    dayEnd: "16:00",
    nightEnabled: false,
    saturdayEnabled: false,
  };
  const r = run(
    [log("t", TURN_CHANGE, "2026-11-09", "16:00", "2026-11-10", "18:00")],
    "2026-11-09",
    "2026-11-10",
    { versions: [DEFAULT_POLICY, p] },
  );
  expect(r.totalSeconds).toBe(11 * 3600);
  expect(r.records[0].policyIds).toContain(DEFAULT_POLICY.id);
  expect(r.records[0].policyIds).toContain("new");
  expect(policyOn("2026-11-09", [p, DEFAULT_POLICY]).id).toBe(DEFAULT_POLICY.id);
  expect(policyOn("2026-11-10", [p, DEFAULT_POLICY]).id).toBe("new");
  const sat = run(
    [
      log("s", TURN_CHANGE, "2026-11-14", "07:00", "2026-11-14", "10:00"),
      log("op", "EM CARREGAMENTO", "2026-11-14", "10:00", "2026-11-14", "11:00"),
    ],
    "2026-11-14",
    "2026-11-14",
    { versions: [DEFAULT_POLICY, p], reasons: [TURN_CHANGE] },
  );
  expect(sat.totalSeconds).toBe(0);
});
test("validação de horários e vigência; versões com mesma data escolhem a última salva", () => {
  expect(shiftPolicySchema.safeParse({ ...DEFAULT_POLICY, dayEnd: "06:00" }).success).toBe(false);
  expect(shiftPolicySchema.safeParse({ ...DEFAULT_POLICY, nightEndFri: "07:00" }).success).toBe(
    false,
  );
  expect(
    shiftPolicySchema.safeParse({ ...DEFAULT_POLICY, effectiveFrom: "2026-02-30" }).success,
  ).toBe(false);
  expect(shiftPolicySchema.safeParse(DEFAULT_POLICY).success).toBe(true);
  expect(
    policyOn("2026-01-01", [DEFAULT_POLICY, { ...DEFAULT_POLICY, id: "second", createdAt: 10 }]).id,
  ).toBe("second");
});
test("totais ajustados, união real, auditoria e modo original conciliam sem criar inícios", () => {
  const logs = [
    log("t", TURN_CHANGE, "2026-11-09", "00:00", "2026-11-10", "08:00"),
    log("b", TURN_CHANGE, "2026-11-09", "00:00", "2026-11-10", "08:00", "B"),
    log("m", "AG MANUTENCAO", "2026-11-09", "07:00", "2026-11-09", "08:00", "C"),
  ];
  const r = run(logs),
    original = run(logs, undefined, undefined, { mode: "original" });
  expect(r.totalSeconds).toBe(25 * 3600);
  expect(r.totalCalendar).toBe(12 * 3600);
  expect(r.totalStarts).toBe(original.totalStarts);
  expect(r.averageSeconds).toBe(original.averageSeconds);
  expect(r.totalSeconds).toBe(r.records.reduce((s, l) => s + l.analysisSeconds, 0));
  expect(r.totalSeconds).toBe(r.equipment.reduce((s, l) => s + l.seconds, 0));
  expect(r.totalSeconds).toBe(r.categories.buckets.reduce((s, l) => s + l.seconds, 0));
  expect(r.totalSeconds).toBe(r.primary.buckets.reduce((s, l) => s + l.seconds, 0));
  expect(r.shiftAudit.originalSeconds).toBe(
    r.shiftAudit.adjustedSeconds + r.shiftAudit.excludedSeconds,
  );
  expect(r.shiftAudit.daily.reduce((s, l) => s + l.excludedSeconds, 0)).toBe(
    r.shiftAudit.excludedSeconds,
  );
  expect(original.totalSeconds).toBe(65 * 3600);
  for (const l of r.records) {
    expect(l.analysisSeconds).toBeGreaterThanOrEqual(0);
    expect(l.clippedSeconds).toBe(l.adjustedClippedSeconds + l.excludedSeconds);
  }
});
test("entrada histórica: mesma regra vale em 2025 e não muta a lista original", () => {
  const logs = [log("t", TURN_CHANGE, "2025-01-06", "18:00", "2025-01-07", "08:00")];
  const before = JSON.stringify(logs),
    r = run(logs, "2025-01-06", "2025-01-07");
  expect(r.totalSeconds).toBe(3600);
  expect(JSON.stringify(logs)).toBe(before);
  expect(
    adjustTurnChanges(logs, "2025-01-06", "2025-01-07", midnight("2025-01-08"), [DEFAULT_POLICY], {
      begin: midnight("2025-01-05"),
      end: midnight("2025-01-09"),
      now: midnight("2025-01-09"),
    }).version,
  ).toBe("shift-overlap-v2-weekend");
});
