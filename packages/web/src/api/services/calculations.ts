export const TZ = "America/Sao_Paulo";
export const REASONS = ["FILA NO CARREGAMENTO", "FILA NO BASCULAMENTO", "AG PARE/SIGA"] as const;
export type Log = {
  id: string;
  key?: string;
  tag: string;
  reason: string;
  status: string;
  shift: string;
  location: string;
  start: number;
  end: number | null;
  sourceStartDate?: number;
  sourceEndDate?: number | null;
};
const df = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function dayOf(ms: number) {
  return df.format(ms);
}
export function nextDay(date: string, delta = 1) {
  return new Date(Date.parse(date + "T12:00:00Z") + delta * 86400000).toISOString().slice(0, 10);
}
export function midnight(date: string) {
  const utc = Date.parse(date + "T00:00:00Z");
  const offset = new Intl.DateTimeFormat("en", {
    timeZone: TZ,
    timeZoneName: "longOffset",
  })
    .formatToParts(utc)
    .find((x) => x.type === "timeZoneName")!.value;
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(offset);
  const minutes = match ? (match[1] === "-" ? -1 : 1) * (+match[2] * 60 + +match[3]) : 0;
  return utc - minutes * 60000;
}
export function unionSeconds(intervals: [number, number][]) {
  const sorted = intervals.slice().sort((a, b) => a[0] - b[0]);
  let total = 0,
    start = 0,
    end = 0;
  for (const [s, e] of sorted) {
    if (e <= s) continue;
    if (s > end) {
      total += Math.max(0, end - start);
      start = s;
      end = e;
    } else end = Math.max(end, e);
  }
  return (total + Math.max(0, end - start)) / 1000;
}
export function normalize(raw: unknown) {
  if (!Array.isArray(raw)) throw new Error("Formato inesperado: a API não retornou uma lista.");
  const ids = new Map<string, Log>();
  const groups = new Map<string, Log[]>();
  let duplicates = 0,
    open = 0;
  for (const item of raw) {
    if (
      !item ||
      typeof item !== "object" ||
      item.id == null ||
      typeof item.equipmentTag !== "string" ||
      typeof item.reasonName !== "string" ||
      typeof item.statusType !== "string" ||
      typeof item.startDate !== "number" ||
      !Number.isFinite(item.startDate) ||
      item.startDate < 1e12
    )
      throw new Error("Validação recusada: campos obrigatórios ou horário inicial inválido.");
    const end = item.endDate == null || item.endDate === 0 ? null : item.endDate;
    if (end !== null && (typeof end !== "number" || !Number.isFinite(end) || end < item.startDate))
      throw new Error("Validação recusada: horário final inválido ou anterior ao início.");
    const log: Log = {
      id: String(item.id),
      tag: item.equipmentTag,
      reason: item.reasonName.trim().toUpperCase(),
      status: item.statusType,
      shift: String(item.shift ?? "Não informado"),
      location: String(item.location ?? "Não informado"),
      start: Math.floor(item.startDate / 1000) * 1000,
      end: end == null ? null : Math.floor(end / 1000) * 1000,
    };
    log.key = `${log.id}:${log.start}:${log.end ?? "open"}`;
    const previous = ids.get(log.key);
    if (previous) {
      if (JSON.stringify(previous) !== JSON.stringify(log))
        throw new Error("Validação recusada: ID repetido com conteúdo divergente.");
      duplicates++;
      continue;
    }
    if (log.end === null) open++;
    ids.set(log.key, log);
    const group = groups.get(log.id) ?? [];
    group.push(log);
    groups.set(log.id, group);
  }
  // GRM may fragment one source ID at a shift boundary. Preserve disjoint
  // segments; a repeated ID alone is not a duplicate.
  for (const group of groups.values()) {
    // A shift-boundary fragment may have zero duration followed by a positive
    // fragment at exactly the same start (GRM ID 51514579). These are disjoint.
    group.sort((a, b) => a.start - b.start || (a.end ?? Infinity) - (b.end ?? Infinity));
    for (let i = 1; i < group.length; i++) {
      const prev = group[i - 1],
        current = group[i];
      if (
        current.tag !== prev.tag ||
        current.reason !== prev.reason ||
        current.status !== prev.status ||
        prev.end === null ||
        current.start < prev.end
      )
        throw new Error("Validação recusada: segmentos do mesmo ID divergentes ou sobrepostos.");
    }
  }
  return {
    logs: [...ids.values()],
    audit: { received: raw.length, unique: ids.size, duplicates, open },
  };
}
export type Filters = {
  from: string;
  to: string;
  reason?: string;
  tag?: string;
  shift?: string;
};
export function calculate(logs: Log[], filters: Filters, asOf = Date.now()) {
  const begin = midnight(filters.from),
    finish = Math.min(midnight(nextDay(filters.to)), asOf);
  const all = logs.filter((l) => REASONS.includes(l.reason as (typeof REASONS)[number]));
  const selected = all.filter(
    (l) =>
      (!filters.reason || l.reason === filters.reason) &&
      (!filters.tag || l.tag === filters.tag) &&
      (!filters.shift || l.shift === filters.shift),
  );
  const visible = selected.filter((l) => l.end !== null && l.start < finish && l.end > begin);
  const buckets = REASONS.map((reason) => ({
    reason,
    seconds: 0,
    starts: 0,
    fullSeconds: 0,
    calendar: 0,
  }));
  const days: {
    date: string;
    seconds: number[];
    starts: number[];
    calendar: number[];
    queueSeconds: number;
    totalSeconds: number;
    queueCalendar: number;
    totalCalendar: number;
  }[] = [];
  for (let date = filters.from; date <= filters.to; date = nextDay(date)) {
    const s = midnight(date),
      e = Math.min(midnight(nextDay(date)), finish);
    const intervals: [number, number][][] = [[], [], []];
    const seconds = [0, 0, 0],
      starts = [0, 0, 0];
    for (const log of selected) {
      if (log.end === null) continue;
      const i = REASONS.indexOf(log.reason as (typeof REASONS)[number]);
      if (log.start >= s && log.start < e) starts[i]++;
      const a = Math.max(s, begin, log.start),
        b = Math.min(e, log.end!);
      if (b > a) {
        seconds[i] += (b - a) / 1000;
        intervals[i].push([a, b]);
      }
    }
    days.push({
      date,
      seconds,
      starts,
      calendar: intervals.map(unionSeconds),
      queueSeconds: seconds[0] + seconds[1],
      totalSeconds: seconds.reduce((a, b) => a + b, 0),
      queueCalendar: unionSeconds([...intervals[0], ...intervals[1]]),
      totalCalendar: unionSeconds(intervals.flat()),
    });
  }
  for (const [i, b] of buckets.entries()) {
    b.seconds = days.reduce((s, d) => s + d.seconds[i], 0);
    b.calendar = days.reduce((s, d) => s + d.calendar[i], 0);
    const begun = selected.filter(
      (l) => l.reason === b.reason && l.end !== null && l.start >= begin && l.start < finish,
    );
    b.starts = begun.length;
    b.fullSeconds = begun.reduce((s, l) => s + (l.end! - l.start) / 1000, 0);
  }
  const equipment = new Map<string, { tag: string; seconds: number; starts: number }>();
  for (const l of visible) {
    const row = equipment.get(l.tag) ?? { tag: l.tag, seconds: 0, starts: 0 };
    row.seconds += (Math.min(l.end!, finish) - Math.max(l.start, begin)) / 1000;
    if (l.start >= begin && l.start < finish) row.starts++;
    equipment.set(l.tag, row);
  }
  const records = visible
    .map((l) => ({
      ...l,
      seconds: (l.end! - l.start) / 1000,
      clippedSeconds: (Math.min(l.end!, finish) - Math.max(l.start, begin)) / 1000,
      startedInPeriod: l.start >= begin && l.start < finish,
    }))
    .sort((a, b) => a.start - b.start);
  const totalSeconds = buckets.reduce((s, b) => s + b.seconds, 0),
    totalStarts = buckets.reduce((s, b) => s + b.starts, 0);
  return {
    buckets,
    days,
    records,
    totalSeconds,
    totalStarts,
    queueSeconds: buckets[0].seconds + buckets[1].seconds,
    queueStarts: buckets[0].starts + buckets[1].starts,
    queueCalendar: days.reduce((s, d) => s + d.queueCalendar, 0),
    totalCalendar: days.reduce((s, d) => s + d.totalCalendar, 0),
    equipment: [...equipment.values()].sort((a, b) => b.seconds - a.seconds),
    tags: [...new Set(all.map((l) => l.tag))].sort(),
    shifts: [...new Set(all.map((l) => l.shift))].sort(),
    open: selected.filter((l) => l.end === null && l.start < finish).length,
    zeroDays: days.filter((d) => d.totalSeconds === 0).length,
    lastEvent: all.length ? all.reduce((max, l) => Math.max(max, l.start), 0) : null,
    begin,
    finish,
  };
}
