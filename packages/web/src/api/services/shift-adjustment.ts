import { dayOf, midnight, nextDay, unionSeconds, type Log } from "./calculations";
import { classify, reasonKey } from "./catalogue";
import { policyOn, type PolicyVersion } from "./shift-policy";

export const ADJUSTMENT_VERSION = "shift-overlap-v2-weekend";
export const TURN_CHANGE = "TROCA DE TURNO/INSPECAO";
export type Interval = [number, number];
export type Participation =
  | "Confirmado"
  | "Sem participação"
  | "Provisório"
  | "Pendente de cobertura";
export type ShiftCoverage = { begin: number; end: number; now: number };
export type ShiftSession = {
  tag: string;
  date: string;
  kind: "Noturno" | "Sábado" | "Domingo";
  start: number;
  evidenceStart: number;
  end: number;
  state: Participation;
  evidenceId: string | null;
  evidenceReason: string | null;
  evidenceAt: number | null;
  policyId: string;
};
export function logKey(l: Log) {
  return l.key ?? `${l.id}:${l.start}:${l.end ?? "open"}`;
}
export function isTurnChange(l: Log) {
  return reasonKey(l.reason) === TURN_CHANGE;
}
export function isParticipationEvidence(l: Log) {
  const group = classify(l.reason).group;
  return (
    (group === "Operação" || group === "Parada Operacional") &&
    !isTurnChange(l) &&
    reasonKey(l.reason) !== "AG MANUTENCAO"
  );
}
function overlaps(a: number, b: number, c: number, d: number) {
  return a < d && b > c;
}
export function mergeIntervals(intervals: Interval[]) {
  const merged: Interval[] = [];
  for (const [s, e] of intervals.filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])) {
    const prev = merged.at(-1);
    if (prev && s <= prev[1]) prev[1] = Math.max(prev[1], e);
    else merged.push([s, e]);
  }
  return merged;
}
export function clipIntervals(intervals: Interval[], begin: number, end: number): Interval[] {
  return intervals
    .map(([a, b]) => [Math.max(a, begin), Math.min(b, end)] as Interval)
    .filter(([a, b]) => b > a);
}
export function adjustTurnChanges(
  logs: Log[],
  from: string,
  to: string,
  finish: number,
  versions: PolicyVersion[],
  coverage: ShiftCoverage,
) {
  const begin = midnight(from);
  const byTag = new Map<string, Log[]>();
  const facts = new Map<
    Log,
    { target: boolean; weekendTarget: boolean; evidence: boolean; unknown: boolean }
  >();
  for (const l of logs) {
    const key = reasonKey(l.reason),
      group = classify(l.reason).group;
    facts.set(l, {
      target: key === TURN_CHANGE,
      weekendTarget: group === "Parada Operacional" && key !== "AG MANUTENCAO",
      evidence:
        (group === "Operação" || group === "Parada Operacional") &&
        key !== TURN_CHANGE &&
        key !== "AG MANUTENCAO",
      unknown: group === "Não catalogado",
    });
    const items = byTag.get(l.tag) ?? [];
    items.push(l);
    byTag.set(l.tag, items);
  }
  const targets = new Set<string>();
  const turnTags = new Set<string>();
  const windows = new Map<string, Interval[]>();
  const sessions: ShiftSession[] = [];
  const stamps = new Map<string, number>();
  function at(date: string, time = "00:00") {
    const key = date + time;
    if (!stamps.has(key)) {
      const [h, m] = time.split(":").map(Number);
      stamps.set(key, midnight(date) + (h * 60 + m) * 60000);
    }
    return stamps.get(key)!;
  }
  function participation(items: Log[], s: number, e: number) {
    let evidence: Log | undefined;
    let unknown = false;
    for (const l of items) {
      const end = Math.min(l.end ?? coverage.end, coverage.end);
      if (end <= l.start || !overlaps(l.start, end, s, e)) continue;
      const fact = facts.get(l)!;
      if (fact.evidence && (!evidence || l.start < evidence.start)) evidence = l;
      if (fact.unknown) unknown = true;
    }
    if (evidence) return { state: "Confirmado" as Participation, evidence };
    // Only absence in a fully requested, validated window can be finalized.
    const incomplete = coverage.begin > s || coverage.end < e;
    const state: Participation = unknown
      ? "Pendente de cobertura"
      : coverage.now < e
        ? "Provisório"
        : incomplete
          ? "Pendente de cobertura"
          : "Sem participação";
    return { state, evidence: undefined };
  }
  const dates = [];
  const weekendWindows: Interval[] = [];
  // A Monday-only selection still intersects the weekend that began Saturday.
  const firstSession = nextDay(from, -1);
  for (let date = nextDay(from, -2); date <= to; date = nextDay(date)) {
    const weekday = new Date(date + "T12:00:00Z").getUTCDay();
    const p = policyOn(date, versions);
    if (date >= firstSession) dates.push({ date, weekday, p });
    if (weekday === 6)
      weekendWindows.push([at(date, p.saturdayEnd), at(nextDay(date, 2), "07:00")]);
  }
  const weekendHit = (s: number, e: number) =>
    weekendWindows.some(([a, b]) => overlaps(s, e, a, b));
  for (const l of logs) {
    const a = Math.max(begin, l.start),
      b = Math.min(finish, l.end ?? finish);
    if (b <= a) continue;
    const fact = facts.get(l)!;
    if (fact.target) turnTags.add(l.tag);
    if (fact.target || (fact.weekendTarget && weekendHit(a, b))) targets.add(l.tag);
  }
  function outsideWeekend(a: number, b: number): Interval[] {
    const out: Interval[] = [];
    for (const [s, e] of weekendWindows) {
      if (!overlaps(a, b, s, e)) continue;
      if (a < s) out.push([a, s]);
      a = e;
    }
    if (a < b) out.push([a, b]);
    return out;
  }
  for (const tag of targets) {
    const items = byTag.get(tag)!;
    const kept: Interval[] = [];
    for (const { date, p, weekday } of dates) {
      if (weekday !== 0 && !turnTags.has(tag)) continue;
      if (weekday >= 1 && weekday <= 5) kept.push([at(date, p.dayStart), at(date, p.dayEnd)]);
      function addSession(kind: ShiftSession["kind"], s: number, evidenceStart: number, e: number) {
        const { state: observed, evidence } = participation(items, evidenceStart, e);
        const state = observed;
        const session: ShiftSession = {
          tag,
          date,
          kind,
          start: s,
          evidenceStart,
          end: e,
          state,
          policyId: p.id,
          evidenceId: evidence?.id ?? null,
          evidenceReason: evidence?.reason ?? null,
          evidenceAt: evidence ? Math.max(evidence.start, evidenceStart) : null,
        };
        if (overlaps(s, e, begin, finish)) sessions.push(session);
        // A provisional no-evidence shift is discounted provisionally. A missing
        // historical window is retained, never silently treated as an idle shift.
        if (state === "Confirmado" || state === "Pendente de cobertura") kept.push([s, e]);
      }
      if (weekday >= 1 && weekday <= 5 && p.nightEnabled)
        addSession(
          "Noturno",
          at(date, p.dayEnd),
          at(date, p.nightStart),
          at(nextDay(date), weekday === 5 ? p.nightEndFri : p.nightEndMonThu),
        );
      if (weekday === 6 && p.saturdayEnabled)
        addSession(
          "Sábado",
          at(date, p.saturdayStart),
          at(date, p.saturdayStart),
          at(date, p.saturdayEnd),
        );
      if (weekday === 0) {
        const start = at(date, p.saturdayStart);
        addSession("Domingo", start, start, at(date, p.saturdayEnd));
      }
    }
    windows.set(tag, mergeIntervals(kept));
  }
  const adjustments = new Map<
    string,
    {
      intervals: Interval[];
      originalClippedSeconds: number;
      adjustedClippedSeconds: number;
      excludedSeconds: number;
      provisionalExcludedSeconds: number;
      pendingSeconds: number;
      policyIds: string[];
      adjustmentState: string;
    }
  >();
  const daily = new Map<
    string,
    {
      date: string;
      tag: string;
      originalSeconds: number;
      adjustedSeconds: number;
      excludedSeconds: number;
    }
  >();
  const sessionsByTag = new Map<string, ShiftSession[]>();
  for (const s of sessions) {
    const items = sessionsByTag.get(s.tag) ?? [];
    items.push(s);
    sessionsByTag.set(s.tag, items);
  }
  for (const l of logs) {
    const fact = facts.get(l)!;
    if (!fact.weekendTarget || l.end === null || !overlaps(l.start, l.end, begin, finish)) continue;
    const a = Math.max(l.start, begin),
      b = Math.min(l.end, finish),
      originalClippedSeconds = (b - a) / 1000;
    const weekend = weekendHit(a, b);
    if (!fact.target && !weekend) continue;
    const related = (sessionsByTag.get(l.tag) ?? []).filter(
      (s) => (fact.target || s.kind === "Domingo") && overlaps(a, b, s.start, s.end),
    );
    const sunday = related.filter(
      (s) =>
        s.kind === "Domingo" && (s.state === "Confirmado" || s.state === "Pendente de cobertura"),
    );
    const intervals = !weekend
      ? clipIntervals(windows.get(l.tag) ?? [], a, b)
      : mergeIntervals([
          ...outsideWeekend(a, b).flatMap(([s, e]) =>
            fact.target ? clipIntervals(windows.get(l.tag) ?? [], s, e) : [[s, e] as Interval],
          ),
          ...clipIntervals(
            sunday.map((s) => [s.start, s.end]),
            a,
            b,
          ),
        ]);
    const adjustedClippedSeconds = unionSeconds(intervals),
      excludedSeconds = originalClippedSeconds - adjustedClippedSeconds;
    const provisionalWindows = related
      .filter((s) => s.state === "Provisório")
      .map((s) => [Math.max(a, s.start), Math.min(b, s.end)] as Interval);
    const provisionalSeconds = unionSeconds(provisionalWindows);
    const keptProvisional = unionSeconds(
      provisionalWindows.flatMap(([s, e]) => clipIntervals(intervals, s, e)),
    );
    const pendingSeconds = unionSeconds(
      related
        .filter((s) => s.state === "Pendente de cobertura")
        .map((s) => [Math.max(a, s.start), Math.min(b, s.end)] as Interval),
    );
    const policyIds = new Set<string>();
    for (let date = dayOf(a); date <= dayOf(b - 1); date = nextDay(date)) {
      policyIds.add(policyOn(date, versions).id);
      const s = at(date),
        e = at(nextDay(date)),
        key = l.tag + ":" + date;
      const row = daily.get(key) ?? {
        date,
        tag: l.tag,
        originalSeconds: 0,
        adjustedSeconds: 0,
        excludedSeconds: 0,
      };
      row.originalSeconds += (Math.min(b, e) - Math.max(a, s)) / 1000;
      row.adjustedSeconds += unionSeconds(clipIntervals(intervals, s, e));
      row.excludedSeconds = row.originalSeconds - row.adjustedSeconds;
      daily.set(key, row);
    }
    related.forEach((s) => policyIds.add(s.policyId));
    adjustments.set(logKey(l), {
      intervals,
      originalClippedSeconds,
      adjustedClippedSeconds,
      excludedSeconds,
      provisionalExcludedSeconds: Math.max(0, provisionalSeconds - keptProvisional),
      pendingSeconds,
      policyIds: [...policyIds],
      adjustmentState:
        pendingSeconds > 0
          ? "Pendente de cobertura"
          : related.some((s) => s.state === "Provisório")
            ? "Provisório"
            : excludedSeconds > 0
              ? weekend
                ? "Ajustado · fim de semana/jornada"
                : "Ajustado"
              : "Preservado",
    });
  }
  return {
    adjustments,
    sessions,
    daily: [...daily.values()].sort(
      (a, b) => a.date.localeCompare(b.date) || a.tag.localeCompare(b.tag),
    ),
    version: ADJUSTMENT_VERSION,
  };
}
