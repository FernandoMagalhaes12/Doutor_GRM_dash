import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { db } from "../packages/web/src/api/database";
import { grmSnapshots } from "../packages/web/src/api/database/schema";
import { readGrmSnapshot, GRM_CLOCK_VERSION } from "../packages/web/src/api/services/grm-clock";
import { readShiftSettings } from "../packages/web/src/api/services/shift-settings";
import { calculateAnalysis, type AnalysisFilters } from "../packages/web/src/api/services/analysis";
import { calculateAnalysis as calculateReference } from "./reference-engines/analysis-before-performance";

// Read-only production snapshot; never calls the provider or stores raw events.
const row = (await db.select().from(grmSnapshots)).find(
  (row) => row.key === `${GRM_CLOCK_VERSION}:2026-10-01/2026-10-31`,
)!;
const snapshot = readGrmSnapshot(JSON.parse(row.payload), row.validatedAt);
const settings = await readShiftSettings();
const context = {
  ...settings,
  coverage: {
    begin: Date.parse(snapshot.queryBegin),
    end: Date.parse(snapshot.queryEnd),
    now: Date.parse("2026-11-09T18:00:00Z"),
  },
};
const base = { from: "2026-10-01", to: "2026-10-31" };
const cases: AnalysisFilters[] = [
  { ...base, mode: "adjusted" },
  { ...base, mode: "original" },
  { ...base, mode: "adjusted", reasons: ["TROCA DE TURNO/INSPECAO"] },
  { ...base, mode: "adjusted", groups: ["Operação"] },
  { ...base, mode: "adjusted", tag: snapshot.logs[0].tag },
  { ...base, mode: "adjusted", shift: snapshot.logs[0].shift },
  { from: "2026-10-16", to: "2026-10-16", mode: "adjusted" },
  { from: "2026-10-30", to: "2026-10-31", mode: "adjusted", status: snapshot.logs[0].status },
];
const results = cases.map((filters) => {
  const referenceStart = performance.now();
  const reference = calculateReference(
    snapshot.logs,
    filters,
    Date.parse(snapshot.queryEnd),
    context,
  );
  const referenceMs = Math.round(performance.now() - referenceStart);
  const referenceHash = createHash("sha256").update(JSON.stringify(reference)).digest("hex");
  const start = performance.now();
  const data = calculateAnalysis(snapshot.logs, filters, Date.parse(snapshot.queryEnd), context);
  const calculated = performance.now();
  const json = JSON.stringify(data);
  const hash = createHash("sha256").update(json).digest("hex");
  if (hash !== referenceHash) throw new Error(`Resultado divergente: ${JSON.stringify(filters)}`);
  return {
    filters,
    sha256: hash,
    referenceSha256: referenceHash,
    records: data.records.length,
    seconds: data.totalSeconds,
    jsonMB: json.length / 1e6,
    referenceMs,
    calculationMs: Math.round(calculated - start),
  };
});
// Historical provider metadata may change between validations. Compare both
// engines against this one immutable read, not yesterday's response digest.
const result = {
  sourceSha256: createHash("sha256").update(row.payload).digest("hex"),
  validatedAt: row.validatedAt,
  results,
};
writeFileSync(
  new URL("./analysis-integrity-current.json", import.meta.url),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
