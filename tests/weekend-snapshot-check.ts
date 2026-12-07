import assert from "node:assert/strict";
import { eq } from "../packages/web/node_modules/drizzle-orm";
import { db } from "../packages/web/src/api/database";
import { grmSnapshots } from "../packages/web/src/api/database/schema";
import { calculateAnalysis } from "../packages/web/src/api/services/analysis";
import { GRM_CLOCK_VERSION, readGrmSnapshot } from "../packages/web/src/api/services/grm-clock";
import { readShiftSettings } from "../packages/web/src/api/services/shift-settings";
import { calculateAnalysis as previous } from "./reference-engines/analysis-before-performance";

const from = "2026-10-01", to = "2026-10-31";
const [row] = await db.select().from(grmSnapshots)
  .where(eq(grmSnapshots.key, `${GRM_CLOCK_VERSION}:${from}/${to}`));
assert(row, "snapshot mensal ausente");
const snapshot = readGrmSnapshot(JSON.parse(row.payload), row.validatedAt);
const end = Date.parse(snapshot.queryEnd);
const context = { ...await readShiftSettings(), coverage: { begin: Date.parse(snapshot.queryBegin), end, now: end + 86400000 } };
const orig = { from, to, mode: "original" as const };
const adjusted = { from, to, mode: "adjusted" as const };
const old = previous(snapshot.logs, orig, end, context);
const raw = calculateAnalysis(snapshot.logs, orig, end, context);
const data = calculateAnalysis(snapshot.logs, adjusted, end, context);
const priorAdjusted = previous(snapshot.logs, adjusted, end, context);
for (const key of ["situations", "categories", "primary", "equipment", "totalSeconds", "totalCalendar", "totalStarts", "averageSeconds", "pareto"] as const) {
  assert.deepEqual(raw[key], old[key], `modo original alterado: ${key}`);
}
let changed = 0;
for (const [i, r] of data.records.entries()) {
  const prior = priorAdjusted.records[i];
  assert(prior && r.key === prior.key);
  for (const key of ["start", "end", "sourceStartDate", "sourceEndDate", "seconds", "clippedSeconds", "reason", "group"] as const) {
    assert.equal(r[key], prior[key]);
  }
  assert.equal(r.clippedSeconds, r.analysisSeconds + r.excludedSeconds);
  if (r.analysisSeconds !== prior.analysisSeconds) {
    assert.equal(r.group, "Parada Operacional");
    assert.notEqual(r.situationKey, "AG MANUTENCAO");
    assert(r.analysisSeconds < prior.analysisSeconds);
    changed++;
  }
}
assert(changed > 0);
assert.equal(data.totalSeconds, data.records.reduce((sum, r) => sum + r.analysisSeconds, 0));
assert.equal(data.shiftAudit.excludedSeconds, raw.totalSeconds - data.totalSeconds);
assert.equal(data.shiftAudit.daily.reduce((sum, r) => sum + r.excludedSeconds, 0), data.shiftAudit.excludedSeconds);
const withoutWeekend = { from: "2026-10-13", to: "2026-10-15", mode: "adjusted" as const };
const weekday = calculateAnalysis(snapshot.logs, withoutWeekend, end, context);
const prevWeekday = previous(snapshot.logs, withoutWeekend, end, context);
assert.deepEqual(weekday.records, prevWeekday.records);
assert.equal(weekday.totalSeconds, prevWeekday.totalSeconds);
console.log(JSON.stringify({ from, to, records: data.records.length, changed, previousAdjustedSeconds: priorAdjusted.totalSeconds, adjustedSeconds: data.totalSeconds, originalSeconds: raw.totalSeconds, incrementalExcludedSeconds: priorAdjusted.totalSeconds - data.totalSeconds, originalAndWeekdayPreserved: true }, null, 2));