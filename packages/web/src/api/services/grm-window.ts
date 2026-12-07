import { normalize } from "./calculations";
import { decodeGrmLogs, GRM_CLOCK_VERSION, type GrmSnapshot } from "./grm-clock";
import { selectQueryWindow } from "./query-window";
const DAY = 86400000;
export function queryParts(begin: number, end: number) {
  if (end - begin <= 31 * DAY) return [{ begin, end }];
  const parts = [];
  for (let start = begin; start < end; start += 16 * DAY)
    parts.push({ begin: start, end: Math.min(start + 16 * DAY, end) });
  return parts;
}
export function mergeQueryParts(
  parts: GrmSnapshot[],
  begin: number,
  end: number,
  now: number,
): GrmSnapshot {
  // Re-run strict source normalization: exact repeats are deduplicated, disjoint
  // fragments preserved and conflicting/overlapping fragments never double-counted.
  const raw = parts.flatMap((p) =>
    p.logs.map((l) => ({
      id: l.id,
      equipmentTag: l.tag,
      reasonName: l.reason,
      statusType: l.status,
      shift: l.shift,
      location: l.location,
      startDate: l.sourceStartDate,
      endDate: l.sourceEndDate,
    })),
  );
  const selected = selectQueryWindow(decodeGrmLogs(normalize(raw)), begin, end, now);
  return {
    ...selected,
    clockVersion: GRM_CLOCK_VERSION,
    queryBegin: new Date(begin).toISOString(),
    queryEnd: new Date(end).toISOString(),
    sourceQuery: { begin: new Date(begin).toISOString(), end: new Date(end).toISOString() },
  };
}
export function providerError(status: number, body: unknown): string {
  const message = body && typeof body === "object" && "message" in body ? String(body.message) : "";
  if (message === "Invalid Access Token")
    return `API GRM HTTP ${status}: Invalid Access Token — token recusado. Verificar credencial.`;
  if (status === 422)
    return "API GRM HTTP 422: parâmetros da consulta recusados pelo provedor. Não confirma falha do token. Última base válida preservada.";
  return `API GRM HTTP ${status}: acesso recusado pelo provedor. Verificar credencial e permissões.`;
}
