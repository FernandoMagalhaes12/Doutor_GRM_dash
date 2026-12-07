import { test, expect, afterAll } from "bun:test";
import { tmpdir } from "node:os";
import { sql, eq } from "drizzle-orm";
// Entire test uses a fresh, isolated SQLite file and mocked provider responses.
// It cannot seed fixtures into the managed production database.
process.env.DATABASE_URL = `file:${tmpdir()}/doutor-grm-qa-${crypto.randomUUID()}.db`;
delete process.env.DATABASE_AUTH_TOKEN;
process.env.GRM_API_TOKEN = "QA_ONLY_NEVER_SENT";
const { db } = await import("../database");
const { grmState, grmSnapshots } = await import("../database/schema");
const { synchronize, readSyncProgress } = await import("./grm");
await db.run(
  sql`CREATE TABLE grm_snapshots (key TEXT PRIMARY KEY, payload TEXT NOT NULL, validated_at INTEGER NOT NULL)`,
);
await db.run(
  sql`CREATE TABLE grm_sync_state (id TEXT PRIMARY KEY, next_attempt INTEGER NOT NULL, last_attempt INTEGER NOT NULL, failures INTEGER NOT NULL, error TEXT)`,
);
const original = globalThis.fetch;
let calls = 0,
  status = 200,
  body: unknown = [
    {
      id: "QA1",
      equipmentTag: "QA-A",
      reasonName: "FILA NO CARREGAMENTO",
      statusType: "Operating",
      startDate: Date.parse("2026-10-01T04:00:00Z"),
      endDate: Date.parse("2026-10-01T05:00:00Z"),
    },
  ];
let retryAfter: string | undefined;
globalThis.fetch = (async (input: URL | RequestInfo) => {
  calls++;
  expect(String(input).startsWith("https://dr-db.grm.valeglobal.net/")).toBe(true);
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      ...(retryAfter ? { "retry-after": retryAfter } : {}),
    },
  });
}) as typeof fetch;
afterAll(() => {
  globalThis.fetch = original;
});
test("parâmetros de jornada persistem sem apagar histórico; revisão concorrente rejeitada", async () => {
  await db.run(
    sql`CREATE TABLE shift_policies (id TEXT PRIMARY KEY, payload TEXT NOT NULL, created_at INTEGER NOT NULL, created_by TEXT NOT NULL)`,
  );
  const { readShiftSettings, saveShiftSettings } = await import("./shift-settings");
  const { DEFAULT_POLICY, policyOn } = await import("./shift-policy");
  const first = await readShiftSettings();
  expect(first.versions).toHaveLength(1);
  const saved = await saveShiftSettings(
    { ...DEFAULT_POLICY, effectiveFrom: "2026-11-10", dayEnd: "16:00", saturdayEnabled: false },
    first.revision,
    "QA-USER",
  );
  expect(saved.versions).toHaveLength(2);
  expect(policyOn("2026-11-09", saved.versions).id).toBe(DEFAULT_POLICY.id);
  expect(policyOn("2026-11-10", saved.versions).dayEnd).toBe("16:00");
  await expect(saveShiftSettings(DEFAULT_POLICY, first.revision, "QA-USER")).rejects.toThrow(
    "outra sessão",
  );
  const again = await readShiftSettings();
  expect(again).toEqual(saved);
  const replacement = await saveShiftSettings(
    { ...DEFAULT_POLICY, effectiveFrom: "2026-11-10", dayEnd: "17:00" },
    saved.revision,
    "QA-USER",
  );
  expect(replacement.versions).toHaveLength(3);
  expect(policyOn("2026-11-10", replacement.versions).dayEnd).toBe("17:00");
  expect(replacement.versions.find((p) => p.id === saved.revision)!.dayEnd).toBe("16:00");
});
async function releaseTestLock() {
  await db.update(grmState).set({ nextAttempt: 0 }).where(eq(grmState.id, "grm"));
}
test("cache persistente, trava global, última base preservada e Retry-After", async () => {
  const first = await synchronize("2026-10-01", "2026-10-30");
  expect(first.validated).toBe(true);
  expect(first.sync.hasData).toBe(true);
  expect(calls).toBe(1);
  expect(first.snapshot?.logs[0].start).toBe(Date.parse("2026-10-01T07:00:00Z"));
  expect(first.snapshot?.logs[0].sourceStartDate).toBe(Date.parse("2026-10-01T04:00:00Z"));
  expect(first.snapshot?.sourceQuery?.begin).toBe("2026-09-30T03:00:00.000Z");
  expect(first.snapshot?.sourceQuery?.end).toBe("2026-10-31T03:00:00.000Z");
  const [second, third] = await Promise.all([
    synchronize("2026-10-01", "2026-10-30"),
    synchronize("2026-10-01", "2026-10-30"),
  ]);
  expect(calls).toBe(1);
  expect(second.validated).toBe(false);
  expect(third.validated).toBe(false);
  expect(second.snapshot).toEqual(first.snapshot);
  expect(third.snapshot).toEqual(first.snapshot);
  await releaseTestLock();
  body = { wrong: "format" };
  const invalid = await synchronize("2026-10-01", "2026-10-30");
  expect(invalid.sync.error).toContain("Formato inesperado");
  expect(invalid.snapshot).toEqual(first.snapshot);
  await releaseTestLock();
  body = [];
  const empty = await synchronize("2026-10-01", "2026-10-30");
  expect(empty.sync.error).toContain("Resposta vazia");
  expect(empty.snapshot).toEqual(first.snapshot);
  await releaseTestLock();
  status = 429;
  body = { message: "limited" };
  retryAfter = "300";
  const before = Date.now();
  const limited = await synchronize("2026-10-01", "2026-10-30");
  expect(limited.validated).toBe(false);
  expect(limited.sync.nextAttempt).toBeGreaterThanOrEqual(before + 300000);
  expect(limited.snapshot).toEqual(first.snapshot);
  await releaseTestLock();
  status = 422;
  body = { message: "Invalid Access Token" };
  retryAfter = undefined;
  const denied = await synchronize("2026-10-01", "2026-10-30");
  expect(denied.sync.error).toContain("Invalid Access Token");
  expect(denied.sync.error).not.toContain("QA_ONLY");
  expect(denied.snapshot).toEqual(first.snapshot);
  await releaseTestLock();
  status = 200;
  body = [
    {
      id: "EXTRA",
      equipmentTag: "QA-A",
      reasonName: "FILA NO CARREGAMENTO",
      statusType: "Operating",
      startDate: Date.parse("2026-09-01T04:00:00Z"),
      endDate: Date.parse("2026-09-01T05:00:00Z"),
    },
  ];
  const onlyOutside = await synchronize("2026-10-01", "2026-10-30");
  expect(onlyOutside.sync.error).toContain("Resposta vazia");
  expect(onlyOutside.snapshot).toEqual(first.snapshot);
  await releaseTestLock();
  body = [
    {
      id: "FUTURE",
      equipmentTag: "QA-A",
      reasonName: "FILA NO CARREGAMENTO",
      statusType: "Operating",
      startDate: Date.now() + 120000,
      endDate: null,
    },
  ];
  const future = await synchronize("2026-10-01", "2026-10-30");
  expect(future.sync.error).toContain("horários futuros");
  expect(future.snapshot).toEqual(first.snapshot);
  await releaseTestLock();
  body = [
    {
      id: "EXTRA",
      equipmentTag: "QA-A",
      reasonName: "FILA NO CARREGAMENTO",
      statusType: "Operating",
      startDate: Date.parse("2026-09-01T04:00:00Z"),
      endDate: Date.parse("2026-09-01T05:00:00Z"),
    },
    {
      id: "CROSS",
      equipmentTag: "QA-A",
      reasonName: "FILA NO CARREGAMENTO",
      statusType: "Operating",
      startDate: Date.parse("2026-10-30T23:00:00Z"),
      endDate: Date.parse("2026-10-31T01:00:00Z"),
    },
  ];
  const accepted = await synchronize("2026-10-01", "2026-10-30");
  expect(accepted.sync.error).toBeNull();
  expect(accepted.snapshot?.logs).toHaveLength(1);
  expect(accepted.snapshot?.audit.outsideQuery).toBe(1);
  expect(accepted.snapshot?.audit.crossingEnd).toBe(1);
  expect(accepted.snapshot?.logs[0].end).toBe(Date.parse("2026-10-31T04:00:00Z"));
});
test("31 dias carregam em duas chamadas espaçadas, sem publicar base parcial; cache e falhas preservados", async () => {
  const mock = globalThis.fetch;
  let batchCalls = 0;
  let failing = false;
  const crossing = {
    id: "CROSS-BATCH",
    equipmentTag: "QA-A",
    reasonName: "FILA NO CARREGAMENTO",
    statusType: "Operating",
    startDate: Date.parse("2026-10-15T22:00:00Z"),
    endDate: Date.parse("2026-10-16T04:00:00Z"),
  };
  globalThis.fetch = (async (input: URL | RequestInfo) => {
    batchCalls++;
    const url = new URL(String(input));
    const start = Date.parse(url.searchParams.get("begin")!);
    const finish = Date.parse(url.searchParams.get("end")!);
    expect(finish - start).toBeLessThanOrEqual(16 * 86400000);
    const rows = [
      crossing,
      start < Date.parse("2026-10-16T00:00:00Z")
        ? {
            ...crossing,
            id: "EARLY",
            startDate: Date.parse("2026-10-01T08:00:00Z"),
            endDate: Date.parse("2026-10-01T09:00:00Z"),
          }
        : {
            ...crossing,
            id: "LAST-DAY",
            startDate: Date.parse("2026-10-31T08:00:00Z"),
            endDate: Date.parse("2026-10-31T10:00:00Z"),
          },
    ];
    return new Response(JSON.stringify(failing ? { message: "limited" } : rows), {
      status: failing ? 429 : 200,
      headers: { "content-type": "application/json", ...(failing ? { "retry-after": "300" } : {}) },
    });
  }) as typeof fetch;
  try {
    await releaseTestLock();
    const first = await synchronize("2026-10-01", "2026-10-31");
    expect(first.validated).toBe(false);
    expect(first.sync.loadingPeriod).toBe(true);
    expect(first.sync.loadedParts).toBe(1);
    expect(first.snapshot).toBeNull();
    expect(first.sync.hasData).toBe(false);
    const partialProgress = await readSyncProgress(
      "2026-10-01",
      "2026-10-31",
      first.sync.lastAttempt,
    );
    expect(partialProgress.refreshing).toBe(false);
    expect(partialProgress.lastSuccess).toBeNull();
    await synchronize("2026-10-01", "2026-10-31");
    expect(batchCalls).toBe(1);
    await releaseTestLock();
    const complete = await synchronize("2026-10-01", "2026-10-31");
    expect(batchCalls).toBe(2);
    expect(complete.validated).toBe(true);
    expect(complete.sync.loadingPeriod).toBe(false);
    expect(complete.sync.hasData).toBe(true);
    expect(complete.sync.staleAfterMs).toBe(900000);
    expect(complete.snapshot?.logs).toHaveLength(3);
    expect(complete.snapshot?.logs.reduce((s, l) => s + (l.end! - l.start) / 1000, 0)).toBe(32400);
    expect(complete.snapshot?.audit.duplicates).toBe(1);
    const cached = await synchronize("2026-10-01", "2026-10-31");
    expect(batchCalls).toBe(2);
    expect(cached.validated).toBe(false);
    expect(cached.snapshot).toEqual(complete.snapshot);
    await releaseTestLock();
    const readOnly = await synchronize("2026-10-01", "2026-10-31", { cacheOnly: true });
    expect(readOnly.validated).toBe(false);
    expect(batchCalls).toBe(2);
    const renewed = await synchronize("2026-10-01", "2026-10-31", { revalidate: true });
    expect(renewed.validated).toBe(true);
    expect(renewed.sync.lastSuccess!).toBeGreaterThanOrEqual(complete.sync.lastSuccess!);
    expect(batchCalls).toBe(3);
    const part = (await db.select().from(grmSnapshots)).find((row) =>
      row.key.endsWith("2026-10-01/2026-10-31:part:0"),
    )!;
    await db.update(grmSnapshots).set({ validatedAt: 0 }).where(eq(grmSnapshots.key, part.key));
    failing = true;
    await releaseTestLock();
    const before = Date.now();
    const failed = await synchronize("2026-10-01", "2026-10-31");
    expect(failed.snapshot).toEqual(renewed.snapshot);
    expect(failed.validated).toBe(false);
    expect(failed.sync.error).toContain("429");
    expect(failed.sync.nextAttempt).toBeGreaterThanOrEqual(before + 300000);
    await db
      .update(grmSnapshots)
      .set({ payload: "invalid JSON", validatedAt: Date.now() })
      .where(eq(grmSnapshots.key, part.key));
    const corruptPart = await synchronize("2026-10-01", "2026-10-31", {
      backgroundWhenCached: true,
    });
    expect(corruptPart.snapshot).toEqual(renewed.snapshot);
    expect(corruptPart.sync.loadingPeriod).toBe(true);
    expect(corruptPart.sync.error).toContain("429");
    expect(batchCalls).toBe(4);
  } finally {
    globalThis.fetch = mock;
  }
});
test("base completa responde sem aguardar GRM lento; concorrência, substituição e falha preservam integridade", async () => {
  const mock = globalThis.fetch;
  const rows = [
    {
      id: "ASYNC",
      equipmentTag: "QA",
      reasonName: "FILA NO CARREGAMENTO",
      statusType: "Operating",
      startDate: Date.parse("2026-09-10T08:00:00Z"),
      endDate: Date.parse("2026-09-10T09:00:00Z"),
    },
  ];
  let count = 0;
  let respond: (response: Response) => void = () => {
    throw new Error("Provider not started");
  };
  globalThis.fetch = (async () => {
    count++;
    if (count === 1) return new Response(JSON.stringify(rows));
    return new Promise<Response>((resolve) => {
      respond = resolve;
    });
  }) as typeof fetch;
  try {
    await releaseTestLock();
    const initial = await synchronize("2026-09-10", "2026-09-10", { backgroundWhenCached: true });
    expect(initial.sync.hasData).toBe(true);
    expect(initial.sync.refreshing).toBe(false);
    await releaseTestLock();
    // This must resolve while the provider Promise is still unresolved.
    const refreshing = await synchronize("2026-09-10", "2026-09-10", {
      backgroundWhenCached: true,
    });
    expect(refreshing.sync.refreshing).toBe(true);
    expect(refreshing.snapshot).toEqual(initial.snapshot);
    const activeProgress = await readSyncProgress(
      "2026-09-10",
      "2026-09-10",
      refreshing.sync.lastAttempt,
    );
    expect(activeProgress.refreshing).toBe(true);
    expect(activeProgress.lastSuccess).toBe(initial.sync.lastSuccess);
    expect(Object.keys(activeProgress).sort()).toEqual([
      "error",
      "lastAttempt",
      "lastSuccess",
      "nextAttempt",
      "refreshing",
      "requestedAttempt",
    ]);
    const activeCached = await synchronize("2026-09-10", "2026-09-10", { cacheOnly: true });
    expect(activeCached.snapshot).toEqual(initial.snapshot);
    expect(count).toBe(2);
    const concurrent = await Promise.all(
      Array.from({ length: 5 }, () =>
        synchronize("2026-09-10", "2026-09-10", { backgroundWhenCached: true }),
      ),
    );
    expect(count).toBe(2);
    concurrent.forEach((result) => expect(result.snapshot).toEqual(initial.snapshot));
    respond(
      new Response(JSON.stringify([{ ...rows[0], endDate: Date.parse("2026-09-10T10:00:00Z") }])),
    );
    const corrected = await synchronize("2026-09-10", "2026-09-10");
    expect(corrected.sync.refreshing).toBe(false);
    expect(corrected.snapshot!.logs[0].end! - corrected.snapshot!.logs[0].start).toBe(7200000);
    expect(initial.snapshot!.logs[0].end! - initial.snapshot!.logs[0].start).toBe(3600000);
    const done = await readSyncProgress("2026-09-10", "2026-09-10", refreshing.sync.lastAttempt);
    expect(done.refreshing).toBe(false);
    expect(done.lastSuccess).toBe(corrected.sync.lastSuccess);
    expect(done.error).toBeNull();
    await releaseTestLock();
    const snapshotOnly = await synchronize("2026-09-10", "2026-09-10", { cacheOnly: true });
    expect(snapshotOnly.snapshot).toEqual(corrected.snapshot);
    await readSyncProgress("2026-09-10", "2026-09-10", refreshing.sync.lastAttempt);
    expect(count).toBe(2);
    await releaseTestLock();
    const beforeFailure = await synchronize("2026-09-10", "2026-09-10", {
      backgroundWhenCached: true,
    });
    expect(beforeFailure.snapshot).toEqual(corrected.snapshot);
    respond(
      new Response(JSON.stringify({ message: "limited" }), {
        status: 429,
        headers: { "retry-after": "300" },
      }),
    );
    const failed = await synchronize("2026-09-10", "2026-09-10");
    expect(failed.snapshot).toEqual(corrected.snapshot);
    expect(failed.sync.error).toContain("429");
    expect(failed.sync.nextAttempt).toBeGreaterThan(Date.now() + 299000);
    expect(count).toBe(3);
    const failedProgress = await readSyncProgress(
      "2026-09-10",
      "2026-09-10",
      beforeFailure.sync.lastAttempt,
    );
    expect(failedProgress.refreshing).toBe(false);
    expect(failedProgress.error).toContain("429");
    expect(failedProgress.lastSuccess).toBe(corrected.sync.lastSuccess);
    await releaseTestLock();
    globalThis.fetch = (async () => {
      throw new DOMException("QA_ONLY_NEVER_SENT", "TimeoutError");
    }) as typeof fetch;
    const timedOut = await synchronize("2026-09-10", "2026-09-10");
    expect(timedOut.snapshot).toEqual(corrected.snapshot);
    expect(timedOut.sync.error).toContain("Falha de conexão");
    expect(timedOut.sync.error).not.toContain("QA_ONLY");
    expect(timedOut.sync.nextAttempt).toBeGreaterThan(Date.now() + 119000);
  } finally {
    globalThis.fetch = mock;
  }
});
test("lease persistente detecta outro worker e expiração sem status preso", async () => {
  const attempt = Date.now();
  await db
    .update(grmState)
    .set({ lastAttempt: attempt, nextAttempt: attempt + 60000, error: null })
    .where(eq(grmState.id, "grm"));
  const active = await readSyncProgress("2026-08-01", "2026-08-01", attempt);
  expect(active.refreshing).toBe(true);
  const expiredAttempt = Date.now() - 61000;
  await db
    .update(grmState)
    .set({ lastAttempt: expiredAttempt, nextAttempt: expiredAttempt + 60000 })
    .where(eq(grmState.id, "grm"));
  const expired = await readSyncProgress("2026-08-01", "2026-08-01", expiredAttempt);
  expect(expired.refreshing).toBe(false);
  expect(expired.error).toContain("Não foi possível confirmar");
  expect(expired.lastSuccess).toBeNull();
  const other = await readSyncProgress("2026-08-01", "2026-08-01", attempt);
  expect(other.refreshing).toBe(false);
});
