import { z } from "zod";
import { dayOf, midnight, nextDay } from "./calculations";
import { TRIP_MAX_DAYS, tripPeriodDays, validTripPeriod, type TripDates } from "../../shared/trip-period";

const ENDPOINT = "https://dr-db.grm.valeglobal.net/app/rest/api/v1/trip-report";
const COOLDOWN = 60_000;
const SHORT_REPORT_BYTES = 8 * 1024 * 1024;
const LONG_REPORT_BYTES = 24 * 1024 * 1024;
const MAX_ROWS = 20_000;

const cell = z.string().max(500).nullish();
const cycleFields = [
  "digQueue",
  "tiltQueue",
  "loadTime",
  "tiltTime",
  "loadManouverTime",
  "tiltManouverTime",
  "emptyMovementTime",
  "fullMovementTime",
] as const;

function cycleTime(steps: unknown[]) {
  let total = 0;
  for (const step of steps) {
    const match = typeof step === "string" && /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(step.trim());
    if (!match) return null;
    total += Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }
  return total;
}

const tripsSchema = z
  .array(
    z
      .object({
        id: z.union([z.string().min(1).max(120), z.number().finite()]),
        endDate: cell,
        endHour: cell,
        shift: cell,
        transportTag: cell,
        transportModel: cell,
        executedSource: cell,
        executedDestiny: cell,
        materialType: cell,
        lithology: cell,
        digQueue: z.unknown().optional(),
        tiltQueue: z.unknown().optional(),
        loadTime: z.unknown().optional(),
        tiltTime: z.unknown().optional(),
        loadManouverTime: z.unknown().optional(),
        tiltManouverTime: z.unknown().optional(),
        emptyMovementTime: z.unknown().optional(),
        fullMovementTime: z.unknown().optional(),
      })
      .transform((row) => ({
        id: row.id,
        endDate: row.endDate,
        endHour: row.endHour,
        shift: row.shift,
        transportTag: row.transportTag,
        ...(row.transportModel !== undefined ? { transportModel: row.transportModel } : {}),
        executedSource: row.executedSource,
        executedDestiny: row.executedDestiny,
        materialType: row.materialType,
        lithology: row.lithology,
        cycleSeconds: cycleTime(cycleFields.map((field) => row[field])),
      })),
  )
  .max(MAX_ROWS);

export function decodeTrips(payload: unknown) {
  // Zod strips unlisted fields, including operators and production indicators.
  return tripsSchema.parse(payload);
}

export function tripWindow({ from, to }: TripDates, now: number) {
  return {
    begin: new Date(midnight(from)).toISOString(),
    // The GRM trip endpoint rejects fractional seconds other than .000.
    end: new Date(Math.min(Math.floor(now / 1000) * 1000, midnight(nextDay(to)))).toISOString(),
  };
}
export function retryAfter(header: string | null, now: number) {
  if (!header) return COOLDOWN;
  const seconds = Number(header);
  const until = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now;
  return Math.max(COOLDOWN, Number.isFinite(until) ? until : 0);
}

async function jsonWithinLimit(response: Response, maxBytes: number): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("missing body");
  let total = 0;
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new Error("too large");
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
  } finally {
    reader.releaseLock();
  }
  chunks.push(decoder.decode());
  return JSON.parse(chunks.join(""));
}

type TripReport = {
  rows: ReturnType<typeof decodeTrips>;
  retrievedAt: number;
  codeMine: string;
};
export class TripReportError extends Error {
  constructor(
    message: string,
    readonly status: "BAD_REQUEST" | "SERVICE_UNAVAILABLE" | "TOO_MANY_REQUESTS" | "BAD_GATEWAY",
    readonly retryInMs = COOLDOWN,
  ) {
    super(message);
  }
}
let running = false;
let nextAttempt = 0;
const recent = new Map<string, TripReport>();

export async function readTrips(dates: TripDates): Promise<TripReport> {
  const now = Date.now();
  if (!validTripPeriod(dates, dayOf(now)))
    throw new TripReportError(
      `Escolha até ${TRIP_MAX_DAYS} dias, a partir de 2025 e não posteriores a hoje.`,
      "BAD_REQUEST",
    );
  const codeMine = process.env.GRM_TRIP_MINE_CODE?.trim();
  if (!codeMine || !/^[a-z0-9_-]{1,50}$/i.test(codeMine))
    throw new TripReportError(
      "Aguardando configuração do código da unidade no GRM.",
      "SERVICE_UNAVAILABLE",
    );
  const token = process.env.GRM_TRIP_API_TOKEN?.trim();
  if (!token)
    throw new TripReportError(
      "Credencial do Relatório de Viagens não configurada no servidor.",
      "SERVICE_UNAVAILABLE",
    );
  const key = `${codeMine}:${dates.from}:${dates.to}`;
  const cached = recent.get(key);
  if (cached && now - cached.retrievedAt < COOLDOWN) return cached;
  if (running || now < nextAttempt)
    throw new TripReportError(
      "A consulta ao GRM aguarda a próxima janela de sincronização.",
      "TOO_MANY_REQUESTS",
      Math.max(1_000, nextAttempt - now),
    );
  const window = tripWindow(dates, now);
  running = true;
  nextAttempt = now + COOLDOWN;
  try {
    const url = new URL(ENDPOINT);
    url.search = new URLSearchParams({ token, ...window, codeMine }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(25_000), redirect: "error" });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      if (response.status === 429 || response.status === 503)
        nextAttempt = Math.max(
          nextAttempt,
          Date.now() + retryAfter(response.headers.get("retry-after"), Date.now()),
        );
      throw new TripReportError(
        `O GRM não retornou o relatório (HTTP ${response.status}).`,
        "BAD_GATEWAY",
        Math.max(COOLDOWN, nextAttempt - Date.now()),
      );
    }
    if (!/^application\/json\b/i.test(response.headers.get("content-type") ?? "")) {
      void response.body?.cancel().catch(() => {});
      throw new TripReportError(
        "O GRM retornou um formato diferente do esperado para viagens.",
        "BAD_GATEWAY",
      );
    }
    let rows: TripReport["rows"];
    try {
      const maxBytes = tripPeriodDays(dates) > 7 ? LONG_REPORT_BYTES : SHORT_REPORT_BYTES;
      rows = decodeTrips(await jsonWithinLimit(response, maxBytes));
    } catch {
      throw new TripReportError(
        "Não foi possível ler ou validar o relatório do GRM. Tente um período menor.",
        "BAD_GATEWAY",
      );
    }
    const report = { rows, retrievedAt: Date.now(), codeMine };
    recent.delete(key);
    recent.set(key, report);
    if (recent.size > 4) recent.delete(recent.keys().next().value!);
    return report;
  } catch (error) {
    if (error instanceof TripReportError) throw error;
    // Never send fetch errors, provider bodies, or token-bearing URLs to the client/logs.
    throw new TripReportError(
      "Não foi possível conectar ao GRM de viagens. Tente novamente em instantes.",
      "BAD_GATEWAY",
    );
  } finally {
    running = false;
  }
}
