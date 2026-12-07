import { midnight, normalize, type Log } from "./calculations";
import { selectQueryWindow } from "./query-window";

// This GRM report encodes the site's local wall clock in a numeric UTC-shaped
// timestamp. Verified against GRM IDs 52972338 and 52971496 (06/11/2026).
// Decode only at the provider boundary; calculation engines use real instants.
export const GRM_CLOCK_VERSION = "grm-site-clock-v1" as const;
export function decodeGrmClock(raw: number): number {
  const date = new Date(raw).toISOString().slice(0, 10);
  return midnight(date) + (raw - Date.parse(date + "T00:00:00Z"));
}
export function decodeGrmLogs(normalized: ReturnType<typeof normalize>) {
  return {
    ...normalized,
    logs: normalized.logs.map((log): Log => {
      const start = decodeGrmClock(log.start);
      const end = log.end === null ? null : decodeGrmClock(log.end);
      return {
        ...log,
        sourceStartDate: log.start,
        sourceEndDate: log.end,
        start,
        end,
        key: `${log.id}:${start}:${end ?? "open"}`,
      };
    }),
  };
}
export type GrmSnapshot = ReturnType<typeof selectQueryWindow> & {
  queryBegin: string;
  queryEnd: string;
  clockVersion?: typeof GRM_CLOCK_VERSION;
  sourceQuery?: { begin: string; end: string };
};
// Existing cached rows retain their original values in storage. Decode once on
// read, never shift an already versioned snapshot, and retain raw source clocks.
export function readGrmSnapshot(snapshot: GrmSnapshot, validatedAt: number): GrmSnapshot {
  if (snapshot.clockVersion === GRM_CLOCK_VERSION) {
    const end = Date.parse(snapshot.queryEnd);
    return end % 1000
      ? { ...snapshot, queryEnd: new Date(Math.floor(end / 1000) * 1000).toISOString() }
      : snapshot;
  }
  // Request bounds have always been real UTC, unlike returned log clocks.
  const begin = Date.parse(snapshot.queryBegin);
  const end = Math.floor(Math.min(Date.parse(snapshot.queryEnd), validatedAt) / 1000) * 1000;
  const normalized = decodeGrmLogs({ logs: snapshot.logs, audit: snapshot.audit });
  const selected = selectQueryWindow(normalized, begin, end, validatedAt);
  return {
    ...selected,
    clockVersion: GRM_CLOCK_VERSION,
    queryBegin: new Date(begin).toISOString(),
    queryEnd: new Date(end).toISOString(),
    sourceQuery: { begin: snapshot.queryBegin, end: snapshot.queryEnd },
  };
}
