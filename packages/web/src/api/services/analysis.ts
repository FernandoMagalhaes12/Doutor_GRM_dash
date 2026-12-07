import { midnight, nextDay, unionSeconds, type Log } from "./calculations";
import { reasonKey } from "./catalogue";
import {
  ANALYSIS_CATALOGUE,
  ANALYSIS_GROUPS,
  classifyForAnalysis,
  type AnalysisGroup,
} from "./analysis-catalogue";
import {
  adjustTurnChanges,
  clipIntervals,
  isTurnChange,
  logKey,
  type ShiftCoverage,
} from "./shift-adjustment";
import { DEFAULT_POLICY, type PolicyVersion } from "./shift-policy";
export type AnalysisFilters = {
  from: string;
  to: string;
  reasons?: string[];
  groups?: AnalysisGroup[];
  tag?: string;
  shift?: string;
  status?: string;
  mode?: "original" | "adjusted";
};
type Interval = [number, number];
type Series = { key: string; name: string; group: AnalysisGroup | "Agregado" };
export function calculateAnalysis(
  logs: Log[],
  filters: AnalysisFilters,
  asOf = Date.now(),
  context?: {
    versions: PolicyVersion[];
    coverage: ShiftCoverage;
    revision: string;
  },
) {
  const begin = midnight(filters.from),
    finish = Math.min(midnight(nextDay(filters.to)), asOf);
  const mode = filters.mode ?? "original";
  const adjustment = context
    ? adjustTurnChanges(logs, filters.from, filters.to, finish, context.versions, context.coverage)
    : null;
  const enriched = logs.map((log) => ({
    ...log,
    ...classifyForAnalysis(log.reason),
    key: log.key ?? `${log.id}:${log.start}:${log.end ?? "open"}`,
    situationKey: reasonKey(log.reason),
  }));
  const period = enriched.filter(
    (l) => l.start < finish && (l.end === null || l.end > begin || l.start >= begin),
  );
  const reasonSet = new Set((filters.reasons ?? []).map(reasonKey)),
    groupSet = new Set(filters.groups ?? []);
  const selected = period.filter(
    (l) =>
      (!reasonSet.size || reasonSet.has(l.situationKey)) &&
      (!groupSet.size || groupSet.has(l.group)) &&
      (!filters.tag || l.tag === filters.tag) &&
      (!filters.shift || l.shift === filters.shift) &&
      (!filters.status || l.status === filters.status),
  );
  const unknown = new Map(
    enriched
      .filter((l) => l.group === "Não catalogado")
      .map((l) => [l.situationKey, { key: l.situationKey, name: l.name, group: l.group }]),
  );
  const observed = new Map<string, number>();
  for (const l of period) observed.set(l.situationKey, (observed.get(l.situationKey) ?? 0) + 1);
  const catalogue = [
    ...ANALYSIS_CATALOGUE,
    ...[...unknown.values()].sort((a, b) => a.name.localeCompare(b.name)),
  ].map((row) => ({ ...row, observed: observed.get(row.key) ?? 0 }));
  const situationSeries = catalogue.filter(
    (row) =>
      (!reasonSet.size || reasonSet.has(row.key)) && (!groupSet.size || groupSet.has(row.group)),
  );
  const categorySeries: Series[] = ANALYSIS_GROUPS.filter(
    (group) => !groupSet.size || groupSet.has(group),
  ).map((group) => ({ key: group, name: group, group }));
  // Index intersecting records once for all three aggregations. Preserve input
  // order within each day so sums, start counts and zero-duration edges agree.
  const dayWindows = [];
  for (let date = filters.from; date <= filters.to; date = nextDay(date)) {
    dayWindows.push({
      date,
      s: Math.max(begin, midnight(date)),
      e: Math.min(finish, midnight(nextDay(date))),
    });
  }
  const dayRecords: (typeof selected)[] = dayWindows.map(() => []);
  for (const l of selected) {
    if (l.end === null) continue;
    const first = Math.max(0, Math.floor((l.start - begin) / 86400000));
    const last = Math.min(
      dayWindows.length - 1,
      Math.max(Math.floor((l.start - begin) / 86400000), Math.ceil((l.end - begin) / 86400000) - 1),
    );
    for (let d = first; d <= last; d++) dayRecords[d].push(l);
  }
  function aggregate(series: Series[], keyOf: (l: (typeof selected)[number]) => string) {
    const index = new Map(series.map((s, i) => [s.key, i]));
    const buckets = series.map((s) => ({
      ...s,
      seconds: 0,
      starts: 0,
      fullSeconds: 0,
      calendar: 0,
    }));
    const days = [];
    for (const [dayIndex, { date, s, e }] of dayWindows.entries()) {
      const intervals: Interval[][] = series.map(() => []);
      const seconds = series.map(() => 0),
        starts = series.map(() => 0);
      for (const l of dayRecords[dayIndex]) {
        if (l.end === null) continue;
        const i = index.get(keyOf(l));
        if (i === undefined) continue;
        if (l.start >= s && l.start < e) starts[i]++;
        const adjusted = mode === "adjusted" ? adjustment?.adjustments.get(l.key) : undefined;
        if (adjusted) {
          for (const [a, b] of adjusted.intervals) {
            const start = Math.max(s, a),
              end = Math.min(e, b);
            if (end > start) {
              seconds[i] += (end - start) / 1000;
              intervals[i].push([start, end]);
            }
          }
        } else {
          const a = Math.max(s, l.start),
            b = Math.min(e, l.end);
          if (b > a) {
            seconds[i] += (b - a) / 1000;
            intervals[i].push([a, b]);
          }
        }
      }
      const calendar = intervals.map(unionSeconds);
      days.push({
        date,
        seconds,
        starts,
        calendar,
        totalSeconds: seconds.reduce((a, b) => a + b, 0),
        totalStarts: starts.reduce((a, b) => a + b, 0),
        totalCalendar: unionSeconds(intervals.flat()),
      });
      buckets.forEach((b, i) => {
        b.seconds += seconds[i];
        b.starts += starts[i];
        b.calendar += calendar[i];
      });
    }
    for (const l of selected) {
      if (l.end === null || l.start < begin || l.start >= finish) continue;
      const i = index.get(keyOf(l));
      if (i !== undefined) buckets[i].fullSeconds += (l.end - l.start) / 1000;
    }
    return { buckets, days };
  }
  const situations = aggregate(situationSeries, (l) => l.situationKey),
    categories = aggregate(categorySeries, (l) => l.group);
  const primaryKeys = new Set(
    [...situations.buckets]
      .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name))
      .slice(0, 5)
      .map((b) => b.key),
  );
  const primary =
    situationSeries.length <= 6
      ? situations
      : aggregate(
          [
            ...situationSeries
              .filter((s) => primaryKeys.has(s.key))
              .sort(
                (a, b) =>
                  situations.buckets.find((x) => x.key === b.key)!.seconds -
                  situations.buckets.find((x) => x.key === a.key)!.seconds,
              ),
            { key: "__remaining", name: "Demais apontamentos", group: "Agregado" },
          ],
          (l) => (primaryKeys.has(l.situationKey) ? l.situationKey : "__remaining"),
        );
  const records = selected
    .filter((l) => l.end !== null && l.start < finish && l.end > begin)
    .map((l) => {
      const clippedSeconds = (Math.min(finish, l.end!) - Math.max(begin, l.start)) / 1000;
      const a = adjustment?.adjustments.get(logKey(l));
      return {
        ...l,
        seconds: (l.end! - l.start) / 1000,
        clippedSeconds,
        adjustedClippedSeconds: a?.adjustedClippedSeconds ?? clippedSeconds,
        excludedSeconds: a?.excludedSeconds ?? 0,
        provisionalExcludedSeconds: a?.provisionalExcludedSeconds || undefined,
        pendingSeconds: a?.pendingSeconds || undefined,
        policyIds: a?.policyIds,
        retainedIntervals:
          a || isTurnChange(l)
            ? (a?.intervals ?? [[Math.max(begin, l.start), Math.min(finish, l.end!)] as Interval])
            : undefined,
        adjustmentState: a?.adjustmentState,
        analysisSeconds:
          mode === "adjusted" ? (a?.adjustedClippedSeconds ?? clippedSeconds) : clippedSeconds,
        startedInPeriod: l.start >= begin && l.start < finish,
      };
    })
    .sort((a, b) => a.start - b.start || a.key.localeCompare(b.key));
  const equipmentMap = new Map<string, { tag: string; seconds: number; starts: number }>();
  for (const l of records) {
    const row = equipmentMap.get(l.tag) ?? { tag: l.tag, seconds: 0, starts: 0 };
    row.seconds += l.analysisSeconds;
    if (l.startedInPeriod) row.starts++;
    equipmentMap.set(l.tag, row);
  }
  const totalSeconds = situations.buckets.reduce((a, b) => a + b.seconds, 0),
    totalStarts = situations.buckets.reduce((a, b) => a + b.starts, 0),
    fullSeconds = situations.buckets.reduce((a, b) => a + b.fullSeconds, 0);
  const sorted = situations.buckets
    .filter((b) => b.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
  const paretoBase = sorted
    .slice(0, 8)
    .map((b) => ({ key: b.key, name: b.name, group: b.group, seconds: b.seconds, members: 1 }));
  if (sorted.length > 8)
    paretoBase.push({
      key: "__others",
      name: `Outros ${sorted.length - 8} apontamentos`,
      group: "Agregado",
      seconds: sorted.slice(8).reduce((a, b) => a + b.seconds, 0),
      members: sorted.length - 8,
    });
  let cumulative = 0;
  const pareto = paretoBase.map((row) => {
    cumulative += row.seconds;
    return {
      ...row,
      share: totalSeconds ? (row.seconds / totalSeconds) * 100 : 0,
      cumulative: totalSeconds ? (cumulative / totalSeconds) * 100 : 0,
    };
  });
  const targetRecords = records.filter((l) => l.retainedIntervals !== undefined);
  const selectedTags = new Set(targetRecords.map((l) => l.tag));
  const auditDays = new Map<
    string,
    {
      date: string;
      tag: string;
      originalSeconds: number;
      adjustedSeconds: number;
      excludedSeconds: number;
    }
  >();
  for (let date = filters.from; date <= filters.to; date = nextDay(date)) {
    const s = midnight(date),
      e = Math.min(finish, midnight(nextDay(date)));
    for (const l of targetRecords) {
      const a = Math.max(s, l.start),
        b = Math.min(e, l.end!);
      if (b <= a) continue;
      const key = date + ":" + l.tag,
        row = auditDays.get(key) ?? {
          date,
          tag: l.tag,
          originalSeconds: 0,
          adjustedSeconds: 0,
          excludedSeconds: 0,
        };
      row.originalSeconds += (b - a) / 1000;
      row.adjustedSeconds += unionSeconds(clipIntervals(l.retainedIntervals ?? [], s, e));
      row.excludedSeconds = row.originalSeconds - row.adjustedSeconds;
      auditDays.set(key, row);
    }
  }
  return {
    shiftAudit: {
      mode,
      version: adjustment?.version ?? null,
      revision: context?.revision ?? DEFAULT_POLICY.id,
      originalSeconds: records.reduce((sum, l) => sum + l.clippedSeconds, 0),
      adjustedSeconds: records.reduce((sum, l) => sum + l.adjustedClippedSeconds, 0),
      excludedSeconds: records.reduce((sum, l) => sum + l.excludedSeconds, 0),
      provisionalExcludedSeconds: records.reduce(
        (sum, l) => sum + (l.provisionalExcludedSeconds ?? 0),
        0,
      ),
      pendingSeconds: records.reduce((sum, l) => sum + (l.pendingSeconds ?? 0), 0),
      sessions: (adjustment?.sessions ?? []).filter((s) => selectedTags.has(s.tag)),
      daily: [...auditDays.values()].sort(
        (a, b) => a.date.localeCompare(b.date) || a.tag.localeCompare(b.tag),
      ),
      policies: context?.versions ?? [DEFAULT_POLICY],
    },
    situations,
    categories,
    primary,
    records,
    catalogue,
    pareto,
    totalSeconds,
    totalStarts,
    fullSeconds,
    totalCalendar: categories.days.reduce((a, b) => a + b.totalCalendar, 0),
    averageSeconds: totalStarts ? fullSeconds / totalStarts : 0,
    equipment: [...equipmentMap.values()].sort(
      (a, b) => b.seconds - a.seconds || a.tag.localeCompare(b.tag),
    ),
    tags: [...new Set(period.map((l) => l.tag))].sort(),
    shifts: [...new Set(period.map((l) => l.shift))].sort(),
    statuses: [...new Set(period.map((l) => l.status))].sort(),
    open: selected.filter((l) => l.end === null).length,
    unknownRecords: selected.filter((l) => l.group === "Não catalogado").length,
    zeroDays: categories.days.filter((d) => !d.totalSeconds).length,
    lastEvent: selected.length ? selected.reduce((max, l) => Math.max(max, l.start), 0) : null,
    begin,
    finish,
  };
}
export type AnalysisData = ReturnType<typeof calculateAnalysis>;
