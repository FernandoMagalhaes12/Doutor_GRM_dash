import { eq, lte, and, inArray } from "drizzle-orm";
import { db } from "../database";
import { grmSnapshots, grmState } from "../database/schema";
import { normalize, midnight, nextDay, dayOf } from "./calculations";
import { selectQueryWindow } from "./query-window";
import { GRM_CLOCK_VERSION, decodeGrmLogs, type GrmSnapshot } from "./grm-clock";
import { queryParts, mergeQueryParts, providerError } from "./grm-window";
import { SnapshotMemoryCache } from "./grm-cache";
const ENDPOINT = "https://dr-db.grm.valeglobal.net/api/v2/status-log-base-report";
const INTERVAL = 60000;
const decodedSnapshots = new SnapshotMemoryCache();
const refreshing = new Map<string, Promise<void>>();
// Metadata-only completion check. Never fetches GRM or reads event payloads.
export async function readSyncProgress(from: string, to: string, requestedAttempt: number) {
  const legacyKey = `${from}/${to}`,
    key = `${GRM_CLOCK_VERSION}:${legacyKey}`;
  const [rows, states] = await Promise.all([
    db
      .select({ key: grmSnapshots.key, validatedAt: grmSnapshots.validatedAt })
      .from(grmSnapshots)
      .where(inArray(grmSnapshots.key, [key, legacyKey])),
    db.select().from(grmState).where(eq(grmState.id, "grm")),
  ]);
  const lastSuccess =
    (rows.find((row) => row.key === key) ?? rows.find((row) => row.key === legacyKey))
      ?.validatedAt ?? null;
  const state = states[0];
  // Other server workers can observe the durable lease even though their own
  // in-memory job map is empty. A completion changes the lease or commits data.
  const leased =
    !!state &&
    state.lastAttempt === requestedAttempt &&
    state.nextAttempt === state.lastAttempt + INTERVAL &&
    Date.now() < state.nextAttempt &&
    (lastSuccess ?? 0) < state.lastAttempt;
  const expiredUnfinished =
    !!state &&
    state.lastAttempt === requestedAttempt &&
    state.nextAttempt === state.lastAttempt + INTERVAL &&
    Date.now() >= state.nextAttempt &&
    (lastSuccess ?? 0) < state.lastAttempt &&
    !refreshing.has(key);
  return {
    requestedAttempt,
    refreshing: refreshing.has(key) || leased,
    lastSuccess,
    lastAttempt: state?.lastAttempt ?? 0,
    nextAttempt: state?.nextAttempt ?? 0,
    error: expiredUnfinished
      ? "Não foi possível confirmar o término da atualização GRM. Última base válida preservada."
      : (state?.error ?? null),
  };
}
export async function synchronize(
  from: string,
  to: string,
  options?: { backgroundWhenCached?: boolean; cacheOnly?: boolean; revalidate?: boolean },
) {
  // Separate clock versions so an older deployment cannot overwrite decoded data.
  const legacyKey = `${from}/${to}`;
  const key = `${GRM_CLOCK_VERSION}:${legacyKey}`;
  const active = refreshing.get(key);
  if (active && !options?.backgroundWhenCached && !options?.cacheOnly) {
    await active;
  }
  let snapshot = (await db.select().from(grmSnapshots).where(eq(grmSnapshots.key, key)))[0];
  if (!snapshot)
    snapshot = (await db.select().from(grmSnapshots).where(eq(grmSnapshots.key, legacyKey)))[0];
  let cached: GrmSnapshot | null = null;
  if (snapshot) {
    try {
      cached = decodedSnapshots.decode(snapshot);
    } catch {
      // Keep the stored base, but do not display clocks that fail validation.
      cached = null;
    }
  }
  const now = Date.now();
  const begin = midnight(nextDay(from, -1));
  const end = Math.floor(Math.min(midnight(nextDay(to)), now) / 1000) * 1000;
  const windows = queryParts(begin, end);
  const pieces: (GrmSnapshot | null)[] = [];
  const partRevisions: number[] = [];
  if (windows.length > 1) {
    const partKeys = windows.map((_, i) => `${key}:part:${i}`);
    const rows = await db.select().from(grmSnapshots).where(inArray(grmSnapshots.key, partKeys));
    const byKey = new Map(rows.map((row) => [row.key, row]));
    for (let i = 0; i < windows.length; i++) {
      const row = byKey.get(partKeys[i]);
      partRevisions.push(row?.validatedAt ?? 0);
      try {
        pieces.push(row && now - row.validatedAt < 900000 ? decodedSnapshots.decode(row) : null);
      } catch {
        // A corrupt cache part is missing, not a reason to publish partial data
        // or discard a previously validated complete snapshot.
        pieces.push(null);
      }
    }
  }
  let pending = windows.length > 1 ? pieces.findIndex((p) => !p) : 0;
  if (pending < 0 && (!cached || to === dayOf(now))) pending = !cached ? 0 : windows.length - 1;
  if (pending < 0 && options?.revalidate)
    pending = partRevisions.indexOf(Math.min(...partRevisions));
  let loadedParts = pieces.filter(Boolean).length;
  let validated = false;
  const staleAfterMs = windows.length > 1 && to < dayOf(now) ? 900000 : 150000;
  await db
    .insert(grmState)
    .values({
      id: "grm",
      nextAttempt: 0,
      lastAttempt: 0,
      failures: 0,
      error: null,
    })
    .onConflictDoNothing();
  // Atomic, persistent lock: one provider request globally, never one per browser/filter.
  const acquired =
    options?.cacheOnly || pending < 0
      ? []
      : await db
          .update(grmState)
          .set({ nextAttempt: now + INTERVAL, lastAttempt: now })
          .where(and(eq(grmState.id, "grm"), lte(grmState.nextAttempt, now)))
          .returning();
  if (acquired.length) {
    const refresh = async () => {
      const current = acquired[0];
      let retry = INTERVAL;
      let committed = false;
      try {
        const token = process.env.GRM_API_TOKEN;
        if (!token) throw new Error("Token GRM não configurado.");
        const window = windows[pending];
        const queryBegin = new Date(window.begin).toISOString();
        const queryEnd = new Date(window.end).toISOString();
        // Query parameters are real UTC instants. Only returned log timestamps
        // carry the site's wall clock; do not apply that decoding to requests.
        const sourceQuery = { begin: queryBegin, end: queryEnd };
        const url = new URL(ENDPOINT);
        url.search = new URLSearchParams({
          token,
          begin: sourceQuery.begin,
          end: sourceQuery.end,
        }).toString();
        const response = await fetch(url, {
          signal: AbortSignal.timeout(45000),
          redirect: "error",
        });
        if (!response.ok) {
          if (response.status === 429 || response.status === 503) {
            const header = response.headers.get("retry-after");
            const parsed = header ? Number(header) : NaN;
            const delay = Number.isFinite(parsed)
              ? parsed * 1000
              : header
                ? Date.parse(header) - now
                : 0;
            retry = Math.max(INTERVAL, Number.isFinite(delay) ? delay : 0);
          }
          if (response.status === 401 || response.status === 403 || response.status === 422) {
            const body = await response.json().catch(() => null);
            throw new Error(providerError(response.status, body));
          }
          throw new Error(`API GRM HTTP ${response.status}. Última base válida preservada.`);
        }
        const normalized = decodeGrmLogs(normalize(await response.json()));
        const receivedAt = Date.now();
        const selected = selectQueryWindow(
          normalized,
          Date.parse(queryBegin),
          Date.parse(queryEnd),
          receivedAt,
        );
        if (selected.logs.length === 0 && snapshot && windows.length === 1)
          throw new Error("Resposta vazia inesperada: última base válida preservada.");
        let payload: GrmSnapshot = {
          ...selected,
          queryBegin,
          queryEnd,
          sourceQuery,
          clockVersion: GRM_CLOCK_VERSION,
        };
        if (windows.length > 1) {
          const part = {
            key: `${key}:part:${pending}`,
            payload: JSON.stringify(payload),
            validatedAt: Date.now(),
          };
          await db
            .insert(grmSnapshots)
            .values(part)
            .onConflictDoUpdate({ target: grmSnapshots.key, set: part });
          pieces[pending] = payload;
          loadedParts = pieces.filter(Boolean).length;
        }
        if (windows.length === 1 || loadedParts === windows.length) {
          if (windows.length > 1)
            payload = mergeQueryParts(
              pieces as GrmSnapshot[],
              begin,
              Date.parse(pieces.at(-1)!.queryEnd),
              Date.now(),
            );
          if (!payload.logs.length && snapshot)
            throw new Error("Resposta vazia inesperada: última base válida preservada.");
          const updated = {
            key,
            payload: JSON.stringify(payload),
            validatedAt: Date.now(),
          };
          await db
            .insert(grmSnapshots)
            .values(updated)
            .onConflictDoUpdate({ target: grmSnapshots.key, set: updated });
          snapshot = updated;
          cached = payload;
          committed = true;
        }
        await db
          .update(grmState)
          .set({
            error: null,
            failures: 0,
            nextAttempt: Math.max(Date.now(), current.lastAttempt + 1) + INTERVAL,
          })
          .where(eq(grmState.id, "grm"));
        validated = committed;
      } catch (error) {
        const known =
          error instanceof Error &&
          /^(API GRM|Validação|Formato|Resposta|Token)/.test(error.message);
        const message = known
          ? (error as Error).message
          : "Falha de conexão com o GRM ou tempo limite excedido. Última base válida preservada.";
        const failures = current.failures + 1;
        retry = Math.max(retry, Math.min(900000, INTERVAL * 2 ** Math.min(failures - 1, 4)));
        await db
          .update(grmState)
          .set({
            error: message,
            failures,
            nextAttempt: Math.max(Date.now(), current.lastAttempt + 1) + retry,
          })
          .where(eq(grmState.id, "grm"));
      }
    };
    // Only a complete, validated base may be returned while a refresh runs.
    // The durable global lock and all commit/validation paths remain identical.
    // Cold loads still await the provider, never exposing partial monthly data.
    const job = refresh().finally(() => refreshing.delete(key));
    refreshing.set(key, job);
    if (cached && options?.backgroundWhenCached) {
      void job.catch(() => {
        // No URL/token or provider payload in logs, including persistence errors.
        console.error("GRM: falha ao persistir o resultado da sincronização.");
      });
    } else await job;
  }
  const state = (await db.select().from(grmState).where(eq(grmState.id, "grm")))[0];
  return {
    snapshot: cached,
    validated,
    sync: {
      lastSuccess: cached ? (snapshot?.validatedAt ?? null) : null,
      lastAttempt: state.lastAttempt,
      refreshing: refreshing.has(key),
      nextAttempt: state.nextAttempt,
      error: state.error,
      stale: !cached || !snapshot || Date.now() - snapshot.validatedAt > staleAfterMs,
      staleAfterMs,
      hasData: !!cached,
      loadingPeriod: windows.length > 1 && loadedParts < windows.length,
      loadedParts,
      totalParts: windows.length,
      source: "API GRM · token exclusivo da Barragem Doutor",
      comparison:
        "Motor conciliado com o CSV exportado do dashboard Momento 1: 9.217 linhas e 90 cruzamentos diários. Comparação da resposta API com essa base ainda pendente.",
    },
  };
}
