import { normalize } from "./calculations";

// GRM can return a superset of the requested window (e.g. shift fragments).
// Preserve complete durations for intersecting logs; clipping is calculate's job.
export function selectQueryWindow(
  normalized: ReturnType<typeof normalize>,
  begin: number,
  end: number,
  receivedAt: number,
) {
  if (!Number.isFinite(begin) || !Number.isFinite(end) || end <= begin)
    throw new Error("Validação recusada: janela de consulta inválida.");
  if (normalized.logs.some(l =>
    l.start > receivedAt + 60000 ||
    (l.end !== null && l.end > receivedAt + 60000)
  ))
    throw new Error("Validação recusada: resposta contém horários futuros.");
  const logs = normalized.logs.filter(l =>
    l.start < end && (l.end === null || l.end > begin || l.start >= begin)
  );
  return {
    logs,
    audit: {
      ...normalized.audit,
      accepted: logs.length,
      outsideQuery: normalized.logs.length - logs.length,
      crossingBegin: logs.filter(l => l.start < begin).length,
      crossingEnd: logs.filter(l => l.end !== null && l.end > end).length,
    },
  };
}