import { db } from "../packages/web/src/api/database";
import { grmSnapshots } from "../packages/web/src/api/database/schema";
import { GRM_CLOCK_VERSION } from "../packages/web/src/api/services/grm-clock";
import { SnapshotMemoryCache } from "../packages/web/src/api/services/grm-cache";
const row = (await db.select().from(grmSnapshots)).find(
  (r) => r.key === `${GRM_CLOCK_VERSION}:2026-10-01/2026-10-31`,
)!;
const cache = new SnapshotMemoryCache();
const begin = performance.now(),
  first = cache.decode(row),
  decoded = performance.now();
const second = cache.decode({ ...row, payload: (" " + row.payload).slice(1) }),
  reused = performance.now();
if (first !== second) throw new Error("Snapshot mensal não foi reutilizado pelo cache limitado");
console.log(
  JSON.stringify({
    decodeMs: Math.round(decoded - begin),
    reuseMs: Math.round(reused - decoded),
    logs: first.logs.length,
    payloadMB: row.payload.length / 1e6,
    sameSnapshot: first === second,
  }),
);
